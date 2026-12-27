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

package webtests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Auto done in a project with a list view only, through both APIs.
func TestAutoDoneParentTaskListOnlyProject(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)
	token := humaTokenFor(t, &testuser1)

	previous := config.ServiceDefaultProjectViews.Get()
	config.ServiceDefaultProjectViews.Set("list")
	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() {
		config.ServiceDefaultProjectViews.Set(previous)
		config.ServiceAutoDoneParentTask.Set(false)
	})

	create := func(t *testing.T, path, body string, into any) {
		t.Helper()
		rec := humaRequest(t, e, http.MethodPost, path, body, token, "")
		require.Equal(t, http.StatusCreated, rec.Code, "body: %s", rec.Body.String())
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), into))
	}

	project := &models.Project{}
	create(t, "/api/v2/projects", `{"title":"shopping"}`, project)
	tasks := make([]*models.Task, 3)
	for i := range tasks {
		tasks[i] = &models.Task{}
		create(t, fmt.Sprintf("/api/v2/projects/%d/tasks", project.ID), `{"title":"item"}`, tasks[i])
	}
	parent := tasks[0]
	for _, child := range tasks[1:] {
		create(t, fmt.Sprintf("/api/v2/tasks/%d/relations", parent.ID), fmt.Sprintf(`{"other_task_id":%d,"relation_kind":"subtask"}`, child.ID), &models.TaskRelation{})
	}

	assertParent := func(t *testing.T, done bool) {
		t.Helper()
		s := db.NewSession()
		defer s.Close()
		stored := &models.Task{}
		has, err := s.ID(parent.ID).Get(stored)
		require.NoError(t, err)
		require.True(t, has)
		assert.Equal(t, done, stored.Done)
		assert.Equal(t, done, !stored.DoneAt.IsZero())
		count, err := s.Where("task_id = ?", parent.ID).Count(&models.TaskBucket{})
		require.NoError(t, err)
		assert.Zero(t, count)
	}

	v1 := func(t *testing.T, id int64, done bool) {
		t.Helper()
		rec := humaRequest(t, e, http.MethodPost, fmt.Sprintf("/api/v1/tasks/%d", id), fmt.Sprintf(`{"title":"item","done":%t}`, done), token, "")
		require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())
	}
	v2 := func(t *testing.T, id int64, done bool) {
		t.Helper()
		rec := humaRequest(t, e, http.MethodPatch, fmt.Sprintf("/api/v2/tasks/%d", id), fmt.Sprintf(`{"done":%t}`, done), token, "application/merge-patch+json")
		require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())
	}

	for name, setDone := range map[string]func(*testing.T, int64, bool){"v1": v1, "v2": v2} {
		t.Run(name, func(t *testing.T) {
			setDone(t, tasks[1].ID, true)
			assertParent(t, false)
			setDone(t, tasks[2].ID, true)
			assertParent(t, true)
			setDone(t, tasks[1].ID, false)
			assertParent(t, false)
			setDone(t, tasks[2].ID, false)
		})
	}
}
