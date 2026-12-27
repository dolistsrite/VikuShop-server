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
	"net/http"
	"strconv"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/modules/auth"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// insertUserWebhookAndLinkShare gives testuser1 a webhook and a link share on a project.
func insertUserWebhookAndLinkShare(t *testing.T, projectID int64) {
	s := db.NewSession()
	defer s.Close()
	_, err := s.Insert(
		&models.Webhook{TargetURL: "https://example.com/leave", Events: []string{"task.updated"}, ProjectID: projectID, CreatedByID: 1, OwnerID: 1, IsEnabled: true},
		&models.LinkSharing{Hash: "leavetest", ProjectID: projectID, Permission: models.PermissionRead, SharingType: models.SharingTypeWithoutPassword, SharedByID: 1},
	)
	require.NoError(t, err)
	require.NoError(t, s.Commit())
}

// Link shares may only be deleted by admins, so leaving must not revoke them.
func TestProjectLeaveKeepsLinkShares(t *testing.T) {
	setup := func(t *testing.T, projectID int64) {
		e, err := setupTestEnv()
		require.NoError(t, err)
		previous := config.ServiceAllowLeavingSharedProjects.GetBool()
		config.ServiceAllowLeavingSharedProjects.Set(true)
		t.Cleanup(func() { config.ServiceAllowLeavingSharedProjects.Set(previous) })
		insertUserWebhookAndLinkShare(t, projectID)

		path := "/api/v2/projects/" + strconv.FormatInt(projectID, 10) + "/users/user1?revoke_link_shares=true&delete_webhooks=false"
		rec := humaRequest(t, e, http.MethodDelete, path, "", humaTokenFor(t, &testuser1), "")
		require.Equal(t, http.StatusNoContent, rec.Code, "body: %s", rec.Body.String())
	}

	t.Run("former admin leaving", func(t *testing.T) {
		// testuser1 only has a read share on project 9 but shared it by link before
		setup(t, 9)
		db.AssertExists(t, "link_shares", map[string]interface{}{"hash": "leavetest"}, false)
		// their own webhooks are deleted, as when an admin removes them
		db.AssertMissing(t, "webhooks", map[string]interface{}{"owner_id": 1, "project_id": 9})
	})
	t.Run("admin removing their own share", func(t *testing.T) {
		// an admin share on project 11, the upstream permission check applies
		setup(t, 11)
		db.AssertMissing(t, "link_shares", map[string]interface{}{"hash": "leavetest"})
	})
}

// Leaving a shared project is deleting one's own user share, see service.allowleavingsharedprojects.
func TestProjectLeave(t *testing.T) {
	setup := func(t *testing.T, enabled bool) func(path, token string) int {
		e, err := setupTestEnv()
		require.NoError(t, err)
		previous := config.ServiceAllowLeavingSharedProjects.GetBool()
		config.ServiceAllowLeavingSharedProjects.Set(enabled)
		t.Cleanup(func() { config.ServiceAllowLeavingSharedProjects.Set(previous) })
		return func(path, token string) int {
			return humaRequest(t, e, http.MethodDelete, path, "", token, "").Code
		}
	}

	for version, success := range map[string]int{"v1": http.StatusOK, "v2": http.StatusNoContent} {
		base := "/api/" + version + "/projects/"
		t.Run(version, func(t *testing.T) {
			t.Run("own read share", func(t *testing.T) {
				del := setup(t, true)
				assert.Equal(t, success, del(base+"9/users/user1", humaTokenFor(t, &testuser1)))
				db.AssertMissing(t, "users_projects", map[string]interface{}{"user_id": 1, "project_id": 9})
			})
			t.Run("share of another user", func(t *testing.T) {
				del := setup(t, true)
				assert.Equal(t, http.StatusForbidden, del(base+"3/users/user2", humaTokenFor(t, &testuser1)))
				db.AssertExists(t, "users_projects", map[string]interface{}{"user_id": 2, "project_id": 3}, false)
			})
			t.Run("switch off", func(t *testing.T) {
				del := setup(t, false)
				assert.Equal(t, http.StatusForbidden, del(base+"9/users/user1", humaTokenFor(t, &testuser1)))
				db.AssertExists(t, "users_projects", map[string]interface{}{"user_id": 1, "project_id": 9}, false)
			})
			t.Run("link share", func(t *testing.T) {
				del := setup(t, true)
				// The link share has the same id as user1.
				token, err := auth.NewLinkShareJWTAuthtoken(&models.LinkSharing{ID: 1, Hash: "test", ProjectID: 1, Permission: models.PermissionRead, SharingType: models.SharingTypeWithoutPassword, SharedByID: 1})
				require.NoError(t, err)
				assert.Equal(t, http.StatusForbidden, del(base+"3/users/user1", token))
				db.AssertExists(t, "users_projects", map[string]interface{}{"user_id": 1, "project_id": 3}, false)
			})
		})
	}
}

func TestHumaInfoLeaveSharedProjects(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)
	previous := config.ServiceAllowLeavingSharedProjects.GetBool()
	t.Cleanup(func() { config.ServiceAllowLeavingSharedProjects.Set(previous) })

	for _, enabled := range []bool{false, true} {
		config.ServiceAllowLeavingSharedProjects.Set(enabled)
		for _, path := range []string{"/api/v1/info", "/api/v2/info"} {
			rec := humaRequest(t, e, http.MethodGet, path, "", "", "")
			require.Equal(t, http.StatusOK, rec.Code, "body: %s", rec.Body.String())
			var body map[string]any
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Contains(t, body, "leave_shared_projects_enabled", path)
			assert.Equal(t, enabled, body["leave_shared_projects_enabled"], path)
		}
	}
}
