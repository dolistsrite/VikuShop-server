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
	"time"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/modules/auth"

	"github.com/labstack/echo/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type commentRequest struct {
	method string
	path   string
	body   string
	status int
}

// setupWritersEditComments loads fresh fixtures and sets service.writerscaneditcomments.
func setupWritersEditComments(t *testing.T, enabled bool) *echo.Echo {
	t.Helper()
	e, err := setupTestEnv()
	require.NoError(t, err)
	previous := config.ServiceWritersCanEditComments.GetBool()
	config.ServiceWritersCanEditComments.Set(enabled)
	t.Cleanup(func() { config.ServiceWritersCanEditComments.Set(previous) })
	return e
}

func writeLinkShareToken(t *testing.T, id, projectID int64, hash string, permission models.Permission) string {
	t.Helper()
	token, err := auth.NewLinkShareJWTAuthtoken(&models.LinkSharing{ID: id, Hash: hash, ProjectID: projectID, Permission: permission, SharingType: models.SharingTypeWithoutPassword, SharedByID: 1})
	require.NoError(t, err)
	return token
}

// commentEditRequests are all ways to change a comment through both API versions.
// The deletes come last, so each entry can run against the same comment.
func commentEditRequests(path string) map[string][]commentRequest {
	return map[string][]commentRequest{
		"v1": {
			{http.MethodPost, "/api/v1" + path, `{"comment":"Changed"}`, http.StatusOK},
			{http.MethodDelete, "/api/v1" + path, "", http.StatusOK},
		},
		"v2": {
			{http.MethodPut, "/api/v2" + path, `{"comment":"Changed"}`, http.StatusOK},
			{http.MethodPatch, "/api/v2" + path, `{"comment":"Patched"}`, http.StatusOK},
			{http.MethodDelete, "/api/v2" + path, "", http.StatusNoContent},
		},
	}
}

func doCommentRequest(t *testing.T, e *echo.Echo, r commentRequest, token string) int {
	t.Helper()
	contentType := ""
	if r.method == http.MethodPatch {
		contentType = "application/merge-patch+json"
	}
	return humaRequest(t, e, r.method, r.path, r.body, token, contentType).Code
}

// Write access to a task is enough to edit and delete every comment on it, see service.writerscaneditcomments.
// testuser1 authored none of the comments used here.
func TestWritersEditComments(t *testing.T) {
	allowed := map[string]string{
		"team write":                "/tasks/16/comments/4",
		"team admin":                "/tasks/17/comments/5",
		"user write":                "/tasks/19/comments/7",
		"user admin":                "/tasks/20/comments/8",
		"parent project team write": "/tasks/22/comments/10",
		"parent project team admin": "/tasks/23/comments/11",
		"parent project user write": "/tasks/25/comments/13",
		"parent project user admin": "/tasks/26/comments/14",
	}
	forbidden := map[string]string{
		"no access":                    "/tasks/14/comments/2",
		"team read only":               "/tasks/15/comments/3",
		"user read only":               "/tasks/18/comments/6",
		"parent project team readonly": "/tasks/21/comments/9",
		"parent project user readonly": "/tasks/24/comments/12",
	}

	for _, version := range []string{"v1", "v2"} {
		t.Run(version, func(t *testing.T) {
			t.Run("writers", func(t *testing.T) {
				e := setupWritersEditComments(t, true)
				token := humaTokenFor(t, &testuser1)
				for name, path := range allowed {
					t.Run(name, func(t *testing.T) {
						for _, r := range commentEditRequests(path)[version] {
							assert.Equal(t, r.status, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
						}
					})
				}
			})
			t.Run("without write access", func(t *testing.T) {
				e := setupWritersEditComments(t, true)
				token := humaTokenFor(t, &testuser1)
				for name, path := range forbidden {
					t.Run(name, func(t *testing.T) {
						for _, r := range commentEditRequests(path)[version] {
							assert.Equal(t, http.StatusForbidden, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
						}
					})
				}
			})
			t.Run("switch off", func(t *testing.T) {
				e := setupWritersEditComments(t, false)
				token := humaTokenFor(t, &testuser1)
				for name, path := range allowed {
					t.Run(name, func(t *testing.T) {
						for _, r := range commentEditRequests(path)[version] {
							assert.Equal(t, http.StatusForbidden, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
						}
					})
				}
			})
			// comment 2 is on task 14, which testuser1 cannot access; task 16 they can write.
			t.Run("comment of another task", func(t *testing.T) {
				e := setupWritersEditComments(t, true)
				token := humaTokenFor(t, &testuser1)
				for _, r := range commentEditRequests("/tasks/16/comments/2")[version] {
					assert.Equal(t, http.StatusNotFound, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
				}
				db.AssertExists(t, "task_comments", map[string]interface{}{"id": 2, "comment": "comment 2"}, false)
			})
			// comment 7 is on task 19; testuser1 can write tasks 16 and 19.
			t.Run("comment of another writable task", func(t *testing.T) {
				e := setupWritersEditComments(t, true)
				token := humaTokenFor(t, &testuser1)
				for _, r := range commentEditRequests("/tasks/16/comments/7")[version] {
					assert.Equal(t, http.StatusNotFound, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
				}
				db.AssertExists(t, "task_comments", map[string]interface{}{"id": 7, "task_id": 19, "comment": "comment 7"}, false)
			})
			// Link shares have no identity, so they stay limited to their own comments.
			t.Run("link share", func(t *testing.T) {
				for name, share := range map[string]struct {
					id         int64
					hash       string
					permission models.Permission
					projectID  int64
					path       string
				}{
					// comment 1 on task 1 is by user1, comment 16 on task 36 too
					"read":  {1, "test", models.PermissionRead, 1, "/tasks/1/comments/1"},
					"admin": {3, "test3", models.PermissionAdmin, 3, "/tasks/32/comments/100"},
					"write": {2, "test2", models.PermissionWrite, 2, "/tasks/13/comments/100"},
				} {
					t.Run(name, func(t *testing.T) {
						e := setupWritersEditComments(t, true)
						if share.projectID != 1 {
							insertComment(t, 100, share.path, 6)
						}
						token := writeLinkShareToken(t, share.id, share.projectID, share.hash, share.permission)
						for _, r := range commentEditRequests(share.path)[version] {
							assert.Equal(t, http.StatusForbidden, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
						}
					})
				}
			})
			t.Run("link share own comment", func(t *testing.T) {
				e := setupWritersEditComments(t, true)
				insertComment(t, 100, "/tasks/13/comments/100", -2)
				token := writeLinkShareToken(t, 2, 2, "test2", models.PermissionWrite)
				for _, r := range commentEditRequests("/tasks/13/comments/100")[version] {
					assert.Equal(t, r.status, doCommentRequest(t, e, r, token), "%s %s", r.method, r.path)
				}
			})
		})
	}
}

// insertComment adds comment id on the task named in path, written by authorID.
func insertComment(t *testing.T, id int64, path string, authorID int64) {
	t.Helper()
	var taskID int64
	_, err := fmt.Sscanf(path, "/tasks/%d/", &taskID)
	require.NoError(t, err)
	s := db.NewSession()
	defer s.Close()
	_, err = s.Insert(&models.TaskComment{ID: id, TaskID: taskID, AuthorID: authorID, Comment: "inserted"})
	require.NoError(t, err)
	require.NoError(t, s.Commit())
}

func TestWritersEditCommentsKeepsAuthor(t *testing.T) {
	for version, method := range map[string]string{"v1": http.MethodPost, "v2": http.MethodPut} {
		t.Run(version, func(t *testing.T) {
			e := setupWritersEditComments(t, true)
			path := "/api/" + version + "/tasks/16/comments/4"
			// a forged author in the body must not stick
			rec := humaRequest(t, e, method, path, `{"comment":"Changed","author":{"id":1}}`, humaTokenFor(t, &testuser1), "")
			require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())

			s := db.NewSession()
			defer s.Close()
			saved := &models.TaskComment{ID: 4}
			has, err := s.Get(saved)
			require.NoError(t, err)
			require.True(t, has)
			assert.Equal(t, "Changed", saved.Comment)
			assert.Equal(t, int64(6), saved.AuthorID)
			assert.Equal(t, 2020, saved.Created.Year())
			assert.WithinDuration(t, time.Now(), saved.Updated, time.Minute)
		})
	}
}

func TestWritersEditCommentsInfo(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		e := setupWritersEditComments(t, enabled)
		for _, path := range []string{"/api/v1/info", "/api/v2/info"} {
			rec := humaRequest(t, e, http.MethodGet, path, "", "", "")
			require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())
			var body map[string]any
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Contains(t, body, "writers_can_edit_comments_enabled", path)
			assert.Equal(t, enabled, body["writers_can_edit_comments_enabled"], path)
		}
	}
}
