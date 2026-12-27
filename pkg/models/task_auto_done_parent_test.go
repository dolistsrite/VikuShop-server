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
	"context"
	"fmt"
	"testing"
	"time"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/license"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
)

func insertTestTask(t *testing.T, s *xorm.Session, projectID, index int64, done bool, repeatAfter int64) *Task {
	t.Helper()
	task := &Task{Title: "auto done test", ProjectID: projectID, Index: index, CreatedByID: 1, RepeatAfter: repeatAfter}
	_, err := s.Insert(task)
	require.NoError(t, err)
	if done {
		_, err = s.ID(task.ID).Cols("done").Update(&Task{Done: true})
		require.NoError(t, err)
	}
	return task
}

func linkTestSubtask(t *testing.T, s *xorm.Session, parentID, childID int64) {
	t.Helper()
	_, err := s.Insert(
		&TaskRelation{TaskID: parentID, OtherTaskID: childID, RelationKind: RelationKindSubtask, CreatedByID: 1},
		&TaskRelation{TaskID: childID, OtherTaskID: parentID, RelationKind: RelationKindParenttask, CreatedByID: 1},
	)
	require.NoError(t, err)
}

func isTestTaskDone(t *testing.T, s *xorm.Session, id int64) bool {
	t.Helper()
	task := &Task{}
	has, err := s.ID(id).Get(task)
	require.NoError(t, err)
	require.True(t, has)
	return task.Done
}

func completeTestSubtask(t *testing.T, s *xorm.Session, u *user.User, child *Task) {
	t.Helper()
	require.NoError(t, (&Task{ID: child.ID, Done: true}).updateSingleTask(s, u, []string{"done"}))
}

func TestAutoDoneParentTask(t *testing.T) {
	u := &user.User{ID: 1}
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	t.Run("all subtasks done completes parent", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		first := insertTestTask(t, s, 1, 902, true, 0)
		last := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, parent.ID, first.ID)
		linkTestSubtask(t, s, parent.ID, last.ID)

		completeTestSubtask(t, s, u, last)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
		stored := &Task{}
		_, err := s.ID(parent.ID).Get(stored)
		require.NoError(t, err)
		assert.False(t, stored.DoneAt.IsZero())
	})

	t.Run("open subtask keeps parent open", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		first := insertTestTask(t, s, 1, 902, false, 0)
		last := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, parent.ID, first.ID)
		linkTestSubtask(t, s, parent.ID, last.ID)

		completeTestSubtask(t, s, u, last)

		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("cascades one level further up", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		grandparent := insertTestTask(t, s, 1, 901, false, 0)
		parent := insertTestTask(t, s, 1, 902, false, 0)
		child := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, grandparent.ID, parent.ID)
		linkTestSubtask(t, s, parent.ID, child.ID)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
		assert.True(t, isTestTaskDone(t, s, grandparent.ID))
	})

	t.Run("reopening a subtask reopens the done parent", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, true, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))

		assert.False(t, isTestTaskDone(t, s, child.ID))
		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("reopen cascades up while parents are done", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		grandparent := insertTestTask(t, s, 1, 901, true, 0)
		parent := insertTestTask(t, s, 1, 902, true, 0)
		child := insertTestTask(t, s, 1, 903, true, 0)
		linkTestSubtask(t, s, grandparent.ID, parent.ID)
		linkTestSubtask(t, s, parent.ID, child.ID)

		require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))

		assert.False(t, isTestTaskDone(t, s, parent.ID))
		assert.False(t, isTestTaskDone(t, s, grandparent.ID))
	})

	t.Run("manually reopening the parent does not close it again", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, true, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		require.NoError(t, (&Task{ID: parent.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))

		assert.False(t, isTestTaskDone(t, s, parent.ID))
		assert.True(t, isTestTaskDone(t, s, child.ID))
	})

	t.Run("reopening a subtask with option off keeps parent done", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		config.ServiceAutoDoneParentTask.Set(false)
		t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(true) })
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, true, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("soft-deleted open subtask is ignored", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		trashed := insertTestTask(t, s, 1, 902, false, 0)
		last := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, parent.ID, trashed.ID)
		linkTestSubtask(t, s, parent.ID, last.ID)
		_, err := s.Exec("UPDATE tasks SET deleted_at = ? WHERE id = ?", time.Now(), trashed.ID)
		require.NoError(t, err)

		completeTestSubtask(t, s, u, last)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("option off does nothing", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		config.ServiceAutoDoneParentTask.Set(false)
		t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(true) })
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, child.ID))
		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("no write access to parent does nothing", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		// User 1 only has read access to project 9, but owns project 1.
		parent := insertTestTask(t, s, 9, 901, false, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, child.ID))
		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	// Project 22 is archived, project 45 is in the trash; user 1 owns both.
	for _, tc := range []struct {
		name      string
		projectID int64
		admin     bool
	}{
		{name: "parent in an archived project", projectID: 22},
		{name: "parent in an archived project with an instance admin", projectID: 22, admin: true},
		{name: "parent in a trashed project", projectID: 45},
	} {
		for _, done := range []bool{true, false} {
			t.Run(fmt.Sprintf("%s is left alone when subtask done is %t", tc.name, done), func(t *testing.T) {
				db.LoadAndAssertFixtures(t)
				s := db.NewSession()
				defer s.Close()
				if tc.admin {
					license.SetForTests([]license.Feature{license.FeatureAdminPanel})
					defer license.ResetForTests()
					_, err := s.ID(u.ID).Cols("is_admin").Update(&user.User{IsAdmin: true})
					require.NoError(t, err)
				}

				// The parent starts in the state the sync would change.
				parent := insertTestTask(t, s, tc.projectID, 901, !done, 0)
				child := insertTestTask(t, s, 1, 902, !done, 0)
				linkTestSubtask(t, s, parent.ID, child.ID)

				require.NoError(t, (&Task{ID: child.ID, Done: done}).updateSingleTask(s, u, []string{"done"}))

				assert.Equal(t, done, isTestTaskDone(t, s, child.ID))
				assert.Equal(t, !done, isTestTaskDone(t, s, parent.ID))
			})
		}
	}

	t.Run("repeating parent is not completed", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 3600)
		child := insertTestTask(t, s, 1, 902, false, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, child.ID))
		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("bulk update completes parent once all subtasks are done", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		first := insertTestTask(t, s, 1, 902, false, 0)
		second := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, parent.ID, first.ID)
		linkTestSubtask(t, s, parent.ID, second.ID)

		_, err := updateTasks(s, u, &Task{Done: true, ProjectID: 1}, []int64{first.ID, second.ID}, []string{"done"}, nil, false)
		require.NoError(t, err)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})
}

func TestAutoDoneParentTaskSideEffects(t *testing.T) {
	u := &user.User{ID: 1}
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	loadTask := func(t *testing.T, s *xorm.Session, id int64) *Task {
		t.Helper()
		task := &Task{}
		has, err := s.ID(id).Get(task)
		require.NoError(t, err)
		require.True(t, has)
		return task
	}

	reopen := func(t *testing.T, s *xorm.Session, child *Task) {
		t.Helper()
		require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))
	}

	t.Run("dispatches a task updated event for the parent", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		events.ClearDispatchedEvents()
		completeTestSubtask(t, s, u, child)
		require.NoError(t, s.Commit())
		events.DispatchPending(context.Background(), s)

		// The subtask dispatches the same event, so checking the name alone would prove nothing.
		var parentEvents []*TaskUpdatedEvent
		for _, e := range events.GetDispatchedEvents((&TaskUpdatedEvent{}).Name()) {
			if event := e.(*TaskUpdatedEvent); event.Task.ID == parent.ID {
				parentEvents = append(parentEvents, event)
			}
		}
		require.Len(t, parentEvents, 1)
		assert.True(t, parentEvents[0].Task.Done)
		assert.Equal(t, u.ID, parentEvents[0].Doer.ID)
	})

	t.Run("reopening without write access to the parent does nothing", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		// User 1 only has read access to project 9, but owns project 1.
		parent := insertTestTask(t, s, 9, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, true, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		reopen(t, s, child)

		assert.False(t, isTestTaskDone(t, s, child.ID))
		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("a subtask with multiple parents syncs each of them", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		first := insertTestTask(t, s, 1, 901, false, 0)
		second := insertTestTask(t, s, 1, 902, false, 0)
		blocked := insertTestTask(t, s, 1, 903, false, 0)
		child := insertTestTask(t, s, 1, 904, false, 0)
		sibling := insertTestTask(t, s, 1, 905, false, 0)
		linkTestSubtask(t, s, first.ID, child.ID)
		linkTestSubtask(t, s, second.ID, child.ID)
		linkTestSubtask(t, s, blocked.ID, child.ID)
		linkTestSubtask(t, s, blocked.ID, sibling.ID)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, first.ID))
		assert.True(t, isTestTaskDone(t, s, second.ID))
		assert.False(t, isTestTaskDone(t, s, blocked.ID))

		reopen(t, s, child)

		assert.False(t, isTestTaskDone(t, s, first.ID))
		assert.False(t, isTestTaskDone(t, s, second.ID))
	})

	t.Run("reopening clears done_at on the parent", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		parent := insertTestTask(t, s, 1, 901, false, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)
		linkTestSubtask(t, s, parent.ID, child.ID)

		completeTestSubtask(t, s, u, child)
		require.False(t, loadTask(t, s, parent.ID).DoneAt.IsZero())

		reopen(t, s, child)

		assert.True(t, loadTask(t, s, parent.ID).DoneAt.IsZero())
	})
}

func TestAutoDoneParentTaskOnNewSubtask(t *testing.T) {
	u := &user.User{ID: 1}
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	setup := func(t *testing.T) *xorm.Session {
		t.Helper()
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		t.Cleanup(func() { s.Close() })
		return s
	}

	link := func(t *testing.T, s *xorm.Session, taskID, otherID int64, kind RelationKind) {
		t.Helper()
		require.NoError(t, (&TaskRelation{TaskID: taskID, OtherTaskID: otherID, RelationKind: kind}).Create(s, u))
	}

	t.Run("a new subtask reopens the done parent", func(t *testing.T) {
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := &Task{Title: "new subtask", ProjectID: 1}
		require.NoError(t, child.Create(s, u))

		link(t, s, parent.ID, child.ID, RelationKindSubtask)

		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("an existing open task linked from the child side reopens the parent", func(t *testing.T) {
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)

		link(t, s, child.ID, parent.ID, RelationKindParenttask)

		assert.False(t, isTestTaskDone(t, s, parent.ID))
		assert.False(t, isTestTaskDone(t, s, child.ID))
	})

	t.Run("a done subtask leaves the parent done", func(t *testing.T) {
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, true, 0)

		link(t, s, parent.ID, child.ID, RelationKindSubtask)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("other relation kinds leave a done task alone", func(t *testing.T) {
		s := setup(t)
		done := insertTestTask(t, s, 1, 901, true, 0)
		open := insertTestTask(t, s, 1, 902, false, 0)

		link(t, s, done.ID, open.ID, RelationKindRelated)

		assert.True(t, isTestTaskDone(t, s, done.ID))
	})

	t.Run("option off does nothing", func(t *testing.T) {
		config.ServiceAutoDoneParentTask.Set(false)
		defer config.ServiceAutoDoneParentTask.Set(true)
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)

		link(t, s, parent.ID, child.ID, RelationKindSubtask)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("no write access to the parent creates the relation only", func(t *testing.T) {
		s := setup(t)
		// User 1 only has read access to project 9, but owns project 1.
		parent := insertTestTask(t, s, 9, 901, true, 0)
		child := insertTestTask(t, s, 1, 902, false, 0)

		link(t, s, child.ID, parent.ID, RelationKindParenttask)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
		require.NoError(t, s.Commit())
		db.AssertExists(t, "task_relations", map[string]interface{}{
			"task_id":       child.ID,
			"other_task_id": parent.ID,
			"relation_kind": RelationKindParenttask,
		}, false)
	})

	t.Run("reopens the grandparent too", func(t *testing.T) {
		s := setup(t)
		grandparent := insertTestTask(t, s, 1, 901, true, 0)
		parent := insertTestTask(t, s, 1, 902, true, 0)
		child := insertTestTask(t, s, 1, 903, false, 0)
		linkTestSubtask(t, s, grandparent.ID, parent.ID)

		link(t, s, parent.ID, child.ID, RelationKindSubtask)

		assert.False(t, isTestTaskDone(t, s, parent.ID))
		assert.False(t, isTestTaskDone(t, s, grandparent.ID))
	})

	t.Run("a relation synced by uid reopens the parent", func(t *testing.T) {
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)
		child := &Task{Title: "synced subtask", ProjectID: 1, UID: "uid-auto-done-child"}
		require.NoError(t, child.Create(s, u))

		_, err := parent.SetRelatedTasksByUID(s, u, map[RelationKind][]string{RelationKindSubtask: {child.UID}})
		require.NoError(t, err)

		assert.False(t, isTestTaskDone(t, s, parent.ID))
	})

	t.Run("a placeholder for an unknown uid does not reopen the parent", func(t *testing.T) {
		s := setup(t)
		parent := insertTestTask(t, s, 1, 901, true, 0)

		changed, err := parent.SetRelatedTasksByUID(s, u, map[RelationKind][]string{RelationKindSubtask: {"uid-not-synced-yet"}})
		require.NoError(t, err)
		require.True(t, changed)

		assert.True(t, isTestTaskDone(t, s, parent.ID))
	})
}

// Clients only fetch a parent again when its updated timestamp moves.
func TestAutoDoneParentTaskBumpsUpdated(t *testing.T) {
	u := &user.User{ID: 1}
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	past := time.Date(2018, 12, 1, 0, 0, 0, 0, time.UTC)

	// The database stores seconds, so the parent is moved into the past instead of comparing with "now".
	backdate := func(t *testing.T, s *xorm.Session, ids ...int64) {
		t.Helper()
		_, err := s.In("id", ids).NoAutoTime().Cols("updated").Update(&Task{Updated: past})
		require.NoError(t, err)
		for _, id := range ids {
			require.True(t, updatedAt(t, s, id).Equal(past))
		}
	}

	for _, tc := range []struct {
		name    string
		done    bool // state of both parents before the trigger
		trigger func(t *testing.T, s *xorm.Session, parent, child *Task)
		linked  bool
	}{
		{
			name:   "completing the last subtask",
			linked: true,
			trigger: func(t *testing.T, s *xorm.Session, _, child *Task) {
				completeTestSubtask(t, s, u, child)
			},
		},
		{
			name:   "reopening a subtask",
			done:   true,
			linked: true,
			trigger: func(t *testing.T, s *xorm.Session, _, child *Task) {
				require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))
			},
		},
		{
			name: "linking an open subtask",
			done: true,
			trigger: func(t *testing.T, s *xorm.Session, parent, child *Task) {
				// From the child side, so that creating the relation alone does not touch the parent.
				require.NoError(t, (&TaskRelation{TaskID: child.ID, OtherTaskID: parent.ID, RelationKind: RelationKindParenttask}).Create(s, u))
			},
		},
	} {
		t.Run(tc.name+" bumps updated on the parent and grandparent", func(t *testing.T) {
			db.LoadAndAssertFixtures(t)
			s := db.NewSession()
			defer s.Close()

			grandparent := insertTestTask(t, s, 1, 901, tc.done, 0)
			parent := insertTestTask(t, s, 1, 902, tc.done, 0)
			// A child already linked to a done parent is done too, a new one is still open.
			child := insertTestTask(t, s, 1, 903, tc.done && tc.linked, 0)
			linkTestSubtask(t, s, grandparent.ID, parent.ID)
			if tc.linked {
				linkTestSubtask(t, s, parent.ID, child.ID)
			}
			backdate(t, s, grandparent.ID, parent.ID)

			tc.trigger(t, s, parent, child)

			assert.Equal(t, !tc.done, isTestTaskDone(t, s, parent.ID))
			assert.True(t, updatedAt(t, s, parent.ID).After(past))
			assert.True(t, updatedAt(t, s, grandparent.ID).After(past))
		})
	}
}

func updatedAt(t *testing.T, s *xorm.Session, id int64) time.Time {
	t.Helper()
	task := &Task{}
	has, err := s.ID(id).Get(task)
	require.NoError(t, err)
	require.True(t, has)
	return task.Updated
}

// The parent obeys kanban bucket limits like any task. A parent which does not fit stays as it is, without
// failing the action on the subtask.
func TestAutoDoneParentTaskBucketLimit(t *testing.T) {
	u := &user.User{ID: 1}
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	// A new project, so that its kanban buckets hold nothing but the parent and its subtask.
	setup := func(t *testing.T) (s *xorm.Session, view *ProjectView, parent, child, grandparent *Task) {
		t.Helper()
		db.LoadAndAssertFixtures(t)
		s = db.NewSession()
		t.Cleanup(func() { s.Close() })

		project := &Project{Title: "bucket limit"}
		require.NoError(t, project.Create(s, u))
		view = &ProjectView{}
		has, err := s.Where("project_id = ? AND view_kind = ?", project.ID, ProjectViewKindKanban).Get(view)
		require.NoError(t, err)
		require.True(t, has)

		parent = &Task{Title: "parent", ProjectID: project.ID}
		require.NoError(t, parent.Create(s, u))
		child = &Task{Title: "child", ProjectID: project.ID}
		require.NoError(t, child.Create(s, u))
		grandparent = &Task{Title: "grandparent", ProjectID: project.ID}
		require.NoError(t, grandparent.Create(s, u))
		linkTestSubtask(t, s, grandparent.ID, parent.ID)
		linkTestSubtask(t, s, parent.ID, child.ID)
		return s, view, parent, child, grandparent
	}

	limitToOne := func(t *testing.T, s *xorm.Session, bucketID int64) {
		t.Helper()
		affected, err := s.ID(bucketID).Cols("limit").Update(&Bucket{Limit: 1})
		require.NoError(t, err)
		require.EqualValues(t, 1, affected)
	}

	// Everything the parent sync could write: done, done_at, updated and the bucket in every view.
	type state struct {
		done    bool
		doneAt  time.Time
		updated time.Time
		buckets map[int64]int64
	}
	stateOf := func(t *testing.T, s *xorm.Session, id int64) state {
		t.Helper()
		task := &Task{}
		has, err := s.ID(id).Get(task)
		require.NoError(t, err)
		require.True(t, has)
		rows := []*TaskBucket{}
		require.NoError(t, s.Where("task_id = ?", id).Find(&rows))
		buckets := map[int64]int64{}
		for _, row := range rows {
			buckets[row.ProjectViewID] = row.BucketID
		}
		return state{done: task.Done, doneAt: task.DoneAt, updated: task.Updated, buckets: buckets}
	}

	// Call before the action; the returned func asserts that the action did not touch these tasks.
	untouched := func(t *testing.T, s *xorm.Session, tasks ...*Task) func() {
		t.Helper()
		before := map[int64]state{}
		for _, task := range tasks {
			// The database stores seconds, so a write is only visible against a time in the past.
			_, err := s.ID(task.ID).NoAutoTime().Cols("updated").Update(&Task{Updated: time.Date(2018, 12, 1, 0, 0, 0, 0, time.UTC)})
			require.NoError(t, err)
			before[task.ID] = stateOf(t, s, task.ID)
		}
		// Drop what the setup queued on this session.
		events.CleanupPending(s)
		events.ClearDispatchedEvents()

		return func() {
			t.Helper()
			for id, want := range before {
				assert.Equal(t, want, stateOf(t, s, id), "task %d", id)
			}
			events.DispatchPending(context.Background(), s)
			for _, e := range events.GetDispatchedEvents((&TaskUpdatedEvent{}).Name()) {
				assert.NotContains(t, before, e.(*TaskUpdatedEvent).Task.ID)
			}
		}
	}

	t.Run("completing with a full done bucket", func(t *testing.T) {
		s, view, parent, child, grandparent := setup(t)
		limitToOne(t, s, view.DoneBucketID)
		verify := untouched(t, s, parent, grandparent)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, child.ID))
		verify()
	})

	t.Run("completing with a full done bucket in a second kanban view", func(t *testing.T) {
		s, view, parent, child, grandparent := setup(t)
		second := &ProjectView{
			Title:                   "second kanban",
			ProjectID:               view.ProjectID,
			ViewKind:                ProjectViewKindKanban,
			BucketConfigurationMode: BucketConfigurationModeManual,
		}
		require.NoError(t, second.Create(s, u))
		filler := &Task{Title: "filler", ProjectID: view.ProjectID}
		require.NoError(t, filler.Create(s, u))
		full := &Bucket{}
		has, err := s.Where("project_view_id = ?", second.ID).OrderBy("position desc, id desc").Get(full)
		require.NoError(t, err)
		require.True(t, has)
		_, err = s.ID(second.ID).Cols("done_bucket_id").Update(&ProjectView{DoneBucketID: full.ID})
		require.NoError(t, err)
		require.NoError(t, (&TaskBucket{TaskID: filler.ID, ProjectViewID: second.ID, BucketID: full.ID}).upsert(s))
		// The subtask takes one of the two places.
		_, err = s.ID(full.ID).Cols("limit").Update(&Bucket{Limit: 2})
		require.NoError(t, err)
		verify := untouched(t, s, parent, grandparent)

		completeTestSubtask(t, s, u, child)

		assert.True(t, isTestTaskDone(t, s, child.ID))
		verify()
	})

	t.Run("reopening with a full default bucket", func(t *testing.T) {
		s, view, parent, child, grandparent := setup(t)
		completeTestSubtask(t, s, u, child)
		require.True(t, isTestTaskDone(t, s, parent.ID))
		defaultBucketID, err := getDefaultBucketID(s, view)
		require.NoError(t, err)
		limitToOne(t, s, defaultBucketID)
		verify := untouched(t, s, parent, grandparent)

		require.NoError(t, (&Task{ID: child.ID, Done: false}).updateSingleTask(s, u, []string{"done"}))

		assert.False(t, isTestTaskDone(t, s, child.ID))
		verify()
	})

	t.Run("linking an open subtask with a full default bucket", func(t *testing.T) {
		s, view, parent, _, grandparent := setup(t)
		require.NoError(t, (&Task{ID: parent.ID, Done: true}).updateSingleTask(s, u, []string{"done"}))
		added := &Task{Title: "added", ProjectID: parent.ProjectID}
		require.NoError(t, added.Create(s, u))
		defaultBucketID, err := getDefaultBucketID(s, view)
		require.NoError(t, err)
		limitToOne(t, s, defaultBucketID)
		verify := untouched(t, s, parent, grandparent)

		require.NoError(t, (&TaskRelation{TaskID: added.ID, OtherTaskID: parent.ID, RelationKind: RelationKindParenttask}).Create(s, u))

		verify()
		require.NoError(t, s.Commit())
		db.AssertExists(t, "task_relations", map[string]interface{}{
			"task_id":       added.ID,
			"other_task_id": parent.ID,
			"relation_kind": RelationKindParenttask,
		}, false)
	})
}
