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

func setDefaultProjectViews(t *testing.T, value any) {
	t.Helper()
	previous := config.ServiceDefaultProjectViews.Get()
	config.ServiceDefaultProjectViews.Set(value)
	t.Cleanup(func() { config.ServiceDefaultProjectViews.Set(previous) })
}

func createProjectWithDefaultViews(t *testing.T, s *xorm.Session, u *user.User) *Project {
	t.Helper()
	p := &Project{Title: "default views"}
	require.NoError(t, p.Create(s, u))
	return p
}

func storedViewTitles(t *testing.T, s *xorm.Session, projectID int64) (titles []string) {
	t.Helper()
	views := []*ProjectView{}
	require.NoError(t, s.Where("project_id = ?", projectID).OrderBy("position").Find(&views))
	for _, v := range views {
		titles = append(titles, v.Title)
	}
	return
}

func projectView(t *testing.T, s *xorm.Session, projectID int64, kind ProjectViewKind) *ProjectView {
	t.Helper()
	view := &ProjectView{}
	has, err := s.Where("project_id = ? AND view_kind = ?", projectID, kind).Get(view)
	require.NoError(t, err)
	require.True(t, has)
	return view
}

func TestDefaultProjectViewsOption(t *testing.T) {
	u := &user.User{ID: 1}
	all := []string{"List", "Gantt", "Table", "Kanban"}

	for name, c := range map[string]struct {
		value any
		want  []string
	}{
		"empty string is upstream":    {"", all},
		"empty list is upstream":      {[]string{}, all},
		"list only":                   {[]string{"list"}, []string{"List"}},
		"configured order is ignored": {[]string{"kanban", "list"}, []string{"List", "Kanban"}},
		"comma separated as from env": {"list, Table", []string{"List", "Table"}},
		"space separated as from env": {"gantt list", []string{"List", "Gantt"}},
		"space in a list entry":       {[]string{"gantt list"}, []string{"List", "Gantt"}},
		"duplicates":                  {[]string{"list", "LIST"}, []string{"List"}},
	} {
		t.Run(name, func(t *testing.T) {
			setDefaultProjectViews(t, c.value)
			db.LoadAndAssertFixtures(t)
			s := db.NewSession()
			defer s.Close()
			existing := storedViewTitles(t, s, 1)

			p := createProjectWithDefaultViews(t, s, u)

			assert.Equal(t, c.want, storedViewTitles(t, s, p.ID))
			assert.Len(t, p.Views, len(c.want))
			assert.Equal(t, existing, storedViewTitles(t, s, 1), "existing views stay")
		})
	}

	t.Run("list view keeps its default filter", func(t *testing.T) {
		setDefaultProjectViews(t, []string{"list"})
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		p := createProjectWithDefaultViews(t, s, u)

		list := projectView(t, s, p.ID, ProjectViewKindList)
		require.NotNil(t, list.Filter)
		assert.Equal(t, "done = false", list.Filter.Filter)
	})

	t.Run("kanban keeps its buckets", func(t *testing.T) {
		setDefaultProjectViews(t, []string{"kanban"})
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		p := createProjectWithDefaultViews(t, s, u)

		kanban := projectView(t, s, p.ID, ProjectViewKindKanban)
		assert.NotZero(t, kanban.DefaultBucketID)
		assert.NotZero(t, kanban.DoneBucketID)
		count, err := s.Where("project_view_id = ?", kanban.ID).Count(&Bucket{})
		require.NoError(t, err)
		assert.Equal(t, int64(3), count)
	})

	t.Run("saved filters keep all views", func(t *testing.T) {
		setDefaultProjectViews(t, []string{"list"})
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		sf := &SavedFilter{Title: "filter", Filters: &TaskCollection{Filter: "done = false"}}
		require.NoError(t, sf.Create(s, u))

		assert.Equal(t, all, storedViewTitles(t, s, getProjectIDFromSavedFilterID(sf.ID)))
	})
}

func TestDefaultProjectViewKinds(t *testing.T) {
	setDefaultProjectViews(t, []string{"list", "calendar"})
	_, err := DefaultProjectViewKinds()
	require.ErrorContains(t, err, "calendar")
}

// Without a kanban view there is no done bucket; marking tasks done must still work.
func TestTasksWithoutKanbanView(t *testing.T) {
	u := &user.User{ID: 1}

	setup := func(t *testing.T) (*xorm.Session, *Project, *Task) {
		setDefaultProjectViews(t, []string{"list"})
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		t.Cleanup(func() { s.Close() })
		p := createProjectWithDefaultViews(t, s, u)
		task := &Task{Title: "milk", ProjectID: p.ID}
		require.NoError(t, task.Create(s, u))
		return s, p, task
	}
	assertNoBuckets := func(t *testing.T, s *xorm.Session, taskID int64) {
		count, err := s.Where("task_id = ?", taskID).Count(&TaskBucket{})
		require.NoError(t, err)
		assert.Zero(t, count)
	}

	t.Run("done and undone", func(t *testing.T) {
		s, _, task := setup(t)
		for _, done := range []bool{true, false} {
			update := &Task{ID: task.ID, Title: task.Title, ProjectID: task.ProjectID, Done: done}
			require.NoError(t, update.Update(s, u))
			saved, err := GetTaskByIDSimple(s, task.ID)
			require.NoError(t, err)
			assert.Equal(t, done, saved.Done)
			assert.Equal(t, done, !saved.DoneAt.IsZero())
			assertNoBuckets(t, s, task.ID)
		}
	})

	t.Run("move in from and out to a project with kanban", func(t *testing.T) {
		s, p, task := setup(t)
		require.NoError(t, (&Task{ID: task.ID, Title: task.Title, ProjectID: 1, Done: true}).Update(s, u))
		count, err := s.Where("task_id = ?", task.ID).Count(&TaskBucket{})
		require.NoError(t, err)
		assert.NotZero(t, count, "project 1 has a kanban view")

		require.NoError(t, (&Task{ID: task.ID, Title: task.Title, ProjectID: p.ID, Done: true}).Update(s, u))
		assertNoBuckets(t, s, task.ID)
	})

	t.Run("duplicate keeps the views of the source", func(t *testing.T) {
		s, p, task := setup(t)
		setDefaultProjectViews(t, "")

		pd := &ProjectDuplicate{ProjectID: p.ID}
		can, err := pd.CanCreate(s, u)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, pd.Create(s, u))

		assert.Equal(t, []string{"List"}, storedViewTitles(t, s, pd.Project.ID))
		assert.NotEqual(t, task.ProjectID, pd.Project.ID)
	})

	t.Run("duplicate of a project with all views keeps them", func(t *testing.T) {
		s, _, _ := setup(t)
		pd := &ProjectDuplicate{ProjectID: 1}
		can, err := pd.CanCreate(s, u)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, pd.Create(s, u))

		assert.Equal(t, storedViewTitles(t, s, 1), storedViewTitles(t, s, pd.Project.ID))
	})

	// A kanban view added later puts done tasks into its done bucket (fix/kanban-done-bucket-291),
	// pinned because list-only projects make adding the board later common.
	t.Run("kanban view added later", func(t *testing.T) {
		s, p, task := setup(t)
		require.NoError(t, (&Task{ID: task.ID, Title: task.Title, ProjectID: p.ID, Done: true}).Update(s, u))

		kanban := &ProjectView{Title: "Kanban", ProjectID: p.ID, ViewKind: ProjectViewKindKanban, BucketConfigurationMode: BucketConfigurationModeManual}
		require.NoError(t, kanban.Create(s, u))

		placed := &TaskBucket{}
		has, err := s.Where("task_id = ? AND project_view_id = ?", task.ID, kanban.ID).Get(placed)
		require.NoError(t, err)
		require.True(t, has)
		assert.Equal(t, kanban.DoneBucketID, placed.BucketID)

		for _, done := range []bool{false, true} {
			require.NoError(t, (&Task{ID: task.ID, Title: task.Title, ProjectID: p.ID, Done: done}).Update(s, u))
		}
		moved := &TaskBucket{}
		has, err = s.Where("task_id = ? AND project_view_id = ?", task.ID, kanban.ID).Get(moved)
		require.NoError(t, err)
		require.True(t, has)
		assert.Equal(t, kanban.DoneBucketID, moved.BucketID)
	})
}
