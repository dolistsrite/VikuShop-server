// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

package models

import (
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
)

// service.defaultprojectviews = list together with service.autodoneparenttask and realtime events.
func TestListOnlyProjectsInterplay(t *testing.T) {
	u := &user.User{ID: 1}

	setup := func(t *testing.T) *xorm.Session {
		t.Helper()
		config.ServiceAutoDoneParentTask.Set(true)
		t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })
		setDefaultProjectViews(t, "list")
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		t.Cleanup(func() { s.Close() })
		return s
	}
	listProject := func(t *testing.T, s *xorm.Session) *Project {
		t.Helper()
		config.ServiceDefaultProjectViews.Set("list")
		return createProjectWithDefaultViews(t, s, u)
	}
	boardProject := func(t *testing.T, s *xorm.Session) (*Project, *ProjectView) {
		t.Helper()
		config.ServiceDefaultProjectViews.Set("")
		p := createProjectWithDefaultViews(t, s, u)
		return p, projectView(t, s, p.ID, ProjectViewKindKanban)
	}
	newTask := func(t *testing.T, s *xorm.Session, projectID int64) *Task {
		t.Helper()
		task := &Task{Title: "item", ProjectID: projectID}
		require.NoError(t, task.Create(s, u))
		return task
	}
	subtaskOf := func(t *testing.T, s *xorm.Session, parent *Task, projectID int64) *Task {
		t.Helper()
		child := newTask(t, s, projectID)
		require.NoError(t, (&TaskRelation{TaskID: parent.ID, OtherTaskID: child.ID, RelationKind: RelationKindSubtask}).Create(s, u))
		return child
	}
	update := func(t *testing.T, s *xorm.Session, task *Task, projectID int64, done bool) {
		t.Helper()
		require.NoError(t, (&Task{ID: task.ID, Title: task.Title, ProjectID: projectID, Done: done}).Update(s, u))
	}
	setDone := func(t *testing.T, s *xorm.Session, task *Task, done bool) {
		t.Helper()
		update(t, s, task, task.ProjectID, done)
	}
	assertDone := func(t *testing.T, s *xorm.Session, task *Task, done bool) {
		t.Helper()
		stored, err := GetTaskByIDSimple(s, task.ID)
		require.NoError(t, err)
		assert.Equal(t, done, stored.Done, "done of task %d", task.ID)
		assert.Equal(t, done, !stored.DoneAt.IsZero(), "done_at of task %d", task.ID)
	}
	bucketsOf := func(t *testing.T, s *xorm.Session, task *Task) (ids []int64) {
		t.Helper()
		rows := []*TaskBucket{}
		require.NoError(t, s.Where("task_id = ?", task.ID).Find(&rows))
		for _, row := range rows {
			ids = append(ids, row.BucketID)
		}
		return
	}

	t.Run("subtasks complete and reopen the parent", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		parent := newTask(t, s, p.ID)
		first := subtaskOf(t, s, parent, p.ID)
		second := subtaskOf(t, s, parent, p.ID)

		setDone(t, s, first, true)
		assertDone(t, s, parent, false)
		setDone(t, s, second, true)
		assertDone(t, s, parent, true)
		assert.Empty(t, bucketsOf(t, s, parent))

		setDone(t, s, first, false)
		assertDone(t, s, parent, false)
		assert.Empty(t, bucketsOf(t, s, parent))
	})

	t.Run("cascades over three levels", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		top := newTask(t, s, p.ID)
		middle := subtaskOf(t, s, top, p.ID)
		bottom := subtaskOf(t, s, middle, p.ID)

		for _, done := range []bool{true, false} {
			setDone(t, s, bottom, done)
			assertDone(t, s, middle, done)
			assertDone(t, s, top, done)
		}
	})

	t.Run("parent with board, subtask in a list only project", func(t *testing.T) {
		s := setup(t)
		list := listProject(t, s)
		board, view := boardProject(t, s)
		parent := newTask(t, s, board.ID)
		child := subtaskOf(t, s, parent, list.ID)

		setDone(t, s, child, true)
		assertDone(t, s, parent, true)
		assert.Equal(t, []int64{view.DoneBucketID}, bucketsOf(t, s, parent))

		setDone(t, s, child, false)
		assertDone(t, s, parent, false)
		assert.NotEqual(t, []int64{view.DoneBucketID}, bucketsOf(t, s, parent))
	})

	t.Run("parent in a list only project, subtask with board", func(t *testing.T) {
		s := setup(t)
		list := listProject(t, s)
		board, view := boardProject(t, s)
		parent := newTask(t, s, list.ID)
		child := subtaskOf(t, s, parent, board.ID)

		setDone(t, s, child, true)
		assertDone(t, s, parent, true)
		assert.Empty(t, bucketsOf(t, s, parent))
		assert.Equal(t, []int64{view.DoneBucketID}, bucketsOf(t, s, child))
	})

	t.Run("a full done bucket still keeps the parent open", func(t *testing.T) {
		s := setup(t)
		list := listProject(t, s)
		board, view := boardProject(t, s)
		setDone(t, s, newTask(t, s, board.ID), true)
		_, err := s.ID(view.DoneBucketID).Cols("limit").Update(&Bucket{Limit: 1})
		require.NoError(t, err)
		parent := newTask(t, s, board.ID)
		child := subtaskOf(t, s, parent, list.ID)

		setDone(t, s, child, true)
		assertDone(t, s, child, true)
		assertDone(t, s, parent, false)
	})

	t.Run("board added later", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		parent := newTask(t, s, p.ID)
		child := subtaskOf(t, s, parent, p.ID)
		setDone(t, s, child, true)

		kanban := &ProjectView{Title: "Kanban", ProjectID: p.ID, ViewKind: ProjectViewKindKanban, BucketConfigurationMode: BucketConfigurationModeManual}
		require.NoError(t, kanban.Create(s, u))
		// The done parent starts in the default bucket, as upstream places all tasks.
		require.Equal(t, []int64{kanban.DefaultBucketID}, bucketsOf(t, s, parent))

		setDone(t, s, child, false)
		assertDone(t, s, parent, false)
		assert.Equal(t, []int64{kanban.DefaultBucketID}, bucketsOf(t, s, parent))

		setDone(t, s, child, true)
		assertDone(t, s, parent, true)
		assert.Equal(t, []int64{kanban.DoneBucketID}, bucketsOf(t, s, parent))
	})

	t.Run("a new open subtask reopens the done parent", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		parent := newTask(t, s, p.ID)
		setDone(t, s, parent, true)

		subtaskOf(t, s, parent, p.ID)

		assertDone(t, s, parent, false)
		assert.Empty(t, bucketsOf(t, s, parent))
	})

	t.Run("moving tasks between projects", func(t *testing.T) {
		s := setup(t)
		list := listProject(t, s)
		otherList := listProject(t, s)
		board, view := boardProject(t, s)
		parent := newTask(t, s, list.ID)
		child := subtaskOf(t, s, parent, list.ID)
		setDone(t, s, child, true)
		assertDone(t, s, parent, true)

		for _, target := range []int64{otherList.ID, board.ID, list.ID} {
			update(t, s, child, target, true)
			assertDone(t, s, child, true)
			assertDone(t, s, parent, true)
			if target == board.ID {
				assert.Equal(t, []int64{view.DoneBucketID}, bucketsOf(t, s, child))
			} else {
				assert.Empty(t, bucketsOf(t, s, child))
			}
		}

		// Moving and reopening in one update.
		update(t, s, child, otherList.ID, false)
		assertDone(t, s, parent, false)
	})

	t.Run("duplicate with subtasks", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		parent := newTask(t, s, p.ID)
		subtaskOf(t, s, parent, p.ID)
		config.ServiceDefaultProjectViews.Set("")

		pd := &ProjectDuplicate{ProjectID: p.ID}
		can, err := pd.CanCreate(s, u)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, pd.Create(s, u))
		assert.Equal(t, []string{"List"}, storedViewTitles(t, s, pd.Project.ID))

		copies := []*Task{}
		require.NoError(t, s.Where("project_id = ?", pd.Project.ID).Find(&copies))
		require.Len(t, copies, 2)
		relation := &TaskRelation{}
		has, err := s.In("task_id", copies[0].ID, copies[1].ID).And("relation_kind = ?", RelationKindSubtask).Get(relation)
		require.NoError(t, err)
		require.True(t, has)
		copiedParent, err := GetTaskByIDSimple(s, relation.TaskID)
		require.NoError(t, err)
		copiedChild, err := GetTaskByIDSimple(s, relation.OtherTaskID)
		require.NoError(t, err)

		setDone(t, s, &copiedChild, true)

		assertDone(t, s, &copiedParent, true)
		assertDone(t, s, parent, false)
		assert.Empty(t, bucketsOf(t, s, &copiedParent))
	})

	t.Run("completing names the project in the realtime event", func(t *testing.T) {
		s := setup(t)
		p := listProject(t, s)
		parent := newTask(t, s, p.ID)
		child := subtaskOf(t, s, parent, p.ID)
		require.NoError(t, s.Commit())
		switchRealtimeProjectEventsOn(t, u.ID)

		ev := runProjectChange(t, s, func() error {
			return (&Task{ID: child.ID, Title: child.Title, ProjectID: p.ID, Done: true}).Update(s, u)
		})

		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)
		assertDone(t, s, parent, true)
	})
}
