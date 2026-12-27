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
	"fmt"
	"net/http"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/web/handler"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAutoDoneParentTask(t *testing.T) {
	testHandler := webHandlerTest{
		user: &testuser1,
		strFunc: func() handler.CObject {
			return &models.Task{}
		},
		t: t,
	}

	isDone := func(t *testing.T, id int64) bool {
		t.Helper()
		s := db.NewSession()
		defer s.Close()
		task := &models.Task{}
		has, err := s.ID(id).Get(task)
		require.NoError(t, err)
		require.True(t, has)
		return task.Done
	}

	// Fixtures: task 29 is the only subtask of task 1.
	t.Run("completing the last subtask completes the parent", func(t *testing.T) {
		config.ServiceAutoDoneParentTask.Set(true)
		t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

		rec, err := testHandler.testUpdateWithUser(nil, map[string]string{"projecttask": "29"}, `{"title":"task #29 with parent task (1)","done":true}`)
		require.NoError(t, err)
		assert.Contains(t, rec.Body.String(), `"done":true`)
		assert.True(t, isDone(t, 29))
		assert.True(t, isDone(t, 1))
	})

	t.Run("disabled by default", func(t *testing.T) {
		config.ServiceAutoDoneParentTask.Set(false)

		_, err := testHandler.testUpdateWithUser(nil, map[string]string{"projecttask": "29"}, `{"title":"task #29 with parent task (1)","done":true}`)
		require.NoError(t, err)
		assert.True(t, isDone(t, 29))
		assert.False(t, isDone(t, 1))
	})
}

// The /api/v2 route ends up in Task.Update too, but its handler and PATCH handling are its own.
func TestAutoDoneParentTaskV2(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)
	token := humaTokenFor(t, &testuser1)

	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	parentDone := func(t *testing.T) bool {
		t.Helper()
		s := db.NewSession()
		defer s.Close()
		task := &models.Task{}
		has, err := s.ID(1).Get(task)
		require.NoError(t, err)
		require.True(t, has)
		return task.Done
	}

	// Fixtures: task 29 is the only subtask of task 1.
	for _, done := range []bool{true, false} {
		rec := humaRequest(t, e, http.MethodPatch, "/api/v2/tasks/29", fmt.Sprintf(`{"done":%t}`, done), token, "application/merge-patch+json")
		require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())
		assert.Equal(t, done, parentDone(t))
	}
}

func TestAutoDoneParentTaskV2NewSubtask(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)
	token := humaTokenFor(t, &testuser1)

	config.ServiceAutoDoneParentTask.Set(true)
	t.Cleanup(func() { config.ServiceAutoDoneParentTask.Set(false) })

	// Fixtures: task 2 is done, task 3 is open.
	rec := humaRequest(t, e, http.MethodPost, "/api/v2/tasks/2/relations", `{"other_task_id":3,"relation_kind":"subtask"}`, token, "")
	require.Equal(t, http.StatusCreated, rec.Code, "body: %s", rec.Body.String())

	s := db.NewSession()
	defer s.Close()
	parent := &models.Task{}
	has, err := s.ID(2).Get(parent)
	require.NoError(t, err)
	require.True(t, has)
	assert.False(t, parent.Done)
}
