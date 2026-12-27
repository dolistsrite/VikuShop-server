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

package migration

import (
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Imports follow service.defaultprojectviews, but keep a kanban view when they bring buckets.
func TestInsertFromStructureDefaultProjectViews(t *testing.T) {
	u := &user.User{ID: 1}

	importProject := func(t *testing.T, p *models.ProjectWithTasksAndBuckets) (views []*models.ProjectView, buckets []*models.Bucket) {
		t.Helper()
		previous := config.ServiceDefaultProjectViews.Get()
		config.ServiceDefaultProjectViews.Set([]string{"list"})
		t.Cleanup(func() { config.ServiceDefaultProjectViews.Set(previous) })
		db.LoadAndAssertFixtures(t)

		require.NoError(t, InsertFromStructure([]*models.ProjectWithTasksAndBuckets{p}, u))

		s := db.NewSession()
		defer s.Close()
		created := &models.Project{}
		has, err := s.Where("title = ?", p.Title).Get(created)
		require.NoError(t, err)
		require.True(t, has)
		require.NoError(t, s.Where("project_id = ?", created.ID).OrderBy("position").Find(&views))
		for _, v := range views {
			require.NoError(t, s.Where("project_view_id = ?", v.ID).Find(&buckets))
		}
		return
	}
	titles := func(views []*models.ProjectView) (out []string) {
		for _, v := range views {
			out = append(out, v.Title)
		}
		return
	}

	t.Run("tasks without buckets", func(t *testing.T) {
		views, _ := importProject(t, &models.ProjectWithTasksAndBuckets{
			Project: models.Project{Title: "imported list"},
			Tasks:   []*models.TaskWithComments{{Task: models.Task{Title: "a", Done: true}}},
		})
		assert.Equal(t, []string{"List"}, titles(views))
	})
	t.Run("empty list", func(t *testing.T) {
		views, _ := importProject(t, &models.ProjectWithTasksAndBuckets{
			Project: models.Project{Title: "imported empty"},
		})
		assert.Equal(t, []string{"List"}, titles(views))
	})
	t.Run("buckets", func(t *testing.T) {
		views, buckets := importProject(t, &models.ProjectWithTasksAndBuckets{
			Project: models.Project{Title: "imported board"},
			Buckets: []*models.Bucket{{ID: 1234, Title: "Imported bucket"}},
			Tasks:   []*models.TaskWithComments{{Task: models.Task{Title: "a", BucketID: 1234}}},
		})
		assert.Equal(t, []string{"List", "Kanban"}, titles(views))
		require.Len(t, buckets, 1)
		assert.Equal(t, "Imported bucket", buckets[0].Title)
	})
	t.Run("own views without kanban and no tasks", func(t *testing.T) {
		views, _ := importProject(t, &models.ProjectWithTasksAndBuckets{
			Project: models.Project{
				Title: "imported views",
				Views: []*models.ProjectView{{ID: 5, Title: "Table", ViewKind: models.ProjectViewKindTable}},
			},
		})
		assert.Equal(t, []string{"Table"}, titles(views))
	})
}
