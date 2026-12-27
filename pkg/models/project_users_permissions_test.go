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
	"time"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/user"

	"code.vikunja.io/api/pkg/web"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
	"xorm.io/xorm/schemas"
)

func TestProjectUser_CanDoSomething(t *testing.T) {
	type fields struct {
		ID          int64
		UserID      int64
		ProjectID   int64
		Permission  Permission
		Created     time.Time
		Updated     time.Time
		CRUDable    web.CRUDable
		Permissions web.Permissions
	}
	type args struct {
		a web.Auth
	}
	tests := []struct {
		name   string
		fields fields
		args   args
		want   map[string]bool
	}{
		{
			name: "CanDoSomething Normally",
			fields: fields{
				ProjectID: 3,
			},
			args: args{
				a: &user.User{ID: 3},
			},
			want: map[string]bool{"CanCreate": true, "CanDelete": true, "CanUpdate": true},
		},
		{
			name: "CanDoSomething for a nonexistant project",
			fields: fields{
				ProjectID: 300,
			},
			args: args{
				a: &user.User{ID: 3},
			},
			want: map[string]bool{"CanCreate": false, "CanDelete": false, "CanUpdate": false},
		},
		{
			name: "CanDoSomething where the user does not have the permissions",
			fields: fields{
				ProjectID: 3,
			},
			args: args{
				a: &user.User{ID: 4},
			},
			want: map[string]bool{"CanCreate": false, "CanDelete": false, "CanUpdate": false},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db.LoadAndAssertFixtures(t)
			s := db.NewSession()
			defer s.Close()

			lu := &ProjectUser{
				ID:          tt.fields.ID,
				UserID:      tt.fields.UserID,
				ProjectID:   tt.fields.ProjectID,
				Permission:  tt.fields.Permission,
				Created:     tt.fields.Created,
				Updated:     tt.fields.Updated,
				CRUDable:    tt.fields.CRUDable,
				Permissions: tt.fields.Permissions,
			}
			if got, _ := lu.CanCreate(s, tt.args.a); got != tt.want["CanCreate"] {
				t.Errorf("ProjectUser.CanCreate() = %v, want %v", got, tt.want["CanCreate"])
			}
			if got, _ := lu.CanDelete(s, tt.args.a); got != tt.want["CanDelete"] {
				t.Errorf("ProjectUser.CanDelete() = %v, want %v", got, tt.want["CanDelete"])
			}
			if got, _ := lu.CanUpdate(s, tt.args.a); got != tt.want["CanUpdate"] {
				t.Errorf("ProjectUser.CanUpdate() = %v, want %v", got, tt.want["CanUpdate"])
			}
		})
	}
}

func enableLeavingSharedProjects(t *testing.T, enabled bool) {
	previous := config.ServiceAllowLeavingSharedProjects.GetBool()
	config.ServiceAllowLeavingSharedProjects.Set(enabled)
	t.Cleanup(func() { config.ServiceAllowLeavingSharedProjects.Set(previous) })
}

func TestProjectUser_LeaveCanDelete(t *testing.T) {
	tests := []struct {
		name      string
		disabled  bool
		projectID int64
		username  string
		a         web.Auth
		want      bool
	}{
		{name: "own read-only share", projectID: 3, username: "user1", a: &user.User{ID: 1}, want: true},
		{name: "own write share", projectID: 10, username: "user1", a: &user.User{ID: 1}, want: true},
		{name: "share of another user", projectID: 3, username: "user2", a: &user.User{ID: 1}},
		{name: "switch off", disabled: true, projectID: 3, username: "user1", a: &user.User{ID: 1}},
		{name: "link share", projectID: 3, username: "user1", a: &LinkSharing{ID: 1, ProjectID: 3, Permission: PermissionWrite}},
		{name: "no direct share", projectID: 2, username: "user1", a: &user.User{ID: 1}},
		{name: "empty username", projectID: 3, username: "", a: &user.User{ID: 1}},
		{name: "nonexisting user", projectID: 3, username: "user1000", a: &user.User{ID: 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db.LoadAndAssertFixtures(t)
			enableLeavingSharedProjects(t, !tt.disabled)
			s := db.NewSession()
			defer s.Close()

			lu := &ProjectUser{ProjectID: tt.projectID, Username: tt.username}

			got, err := lu.CanDelete(s, tt.a)
			require.NoError(t, err)
			assert.Equal(t, tt.want, got, "CanDelete")

			canCreate, err := lu.CanCreate(s, tt.a)
			require.NoError(t, err)
			assert.False(t, canCreate, "CanCreate")

			canUpdate, err := lu.CanUpdate(s, tt.a)
			require.NoError(t, err)
			assert.False(t, canUpdate, "CanUpdate")
		})
	}
}

// A username variant must not be treated as the own share. MySQL compares usernames
// case-insensitively, there the variant is the same user.
func TestProjectUser_LeaveUsernameVariant(t *testing.T) {
	if db.Type() == schemas.MYSQL {
		t.Skip("usernames are case-insensitive on MySQL")
	}
	db.LoadAndAssertFixtures(t)
	enableLeavingSharedProjects(t, true)
	s := db.NewSession()
	defer s.Close()

	can, err := (&ProjectUser{ProjectID: 3, Username: "USER1"}).CanDelete(s, &user.User{ID: 1})
	require.NoError(t, err)
	assert.False(t, can)
}

// Leaving removes the direct share only, access from elsewhere stays.
func TestProjectUser_LeaveKeepsOtherAccess(t *testing.T) {
	leave := func(t *testing.T, s *xorm.Session, projectID int64) {
		doer := &user.User{ID: 1}
		lu := &ProjectUser{ProjectID: projectID, Username: "user1"}
		can, err := lu.CanDelete(s, doer)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, lu.Delete(s, doer))
		require.NoError(t, s.Commit())
		db.AssertMissing(t, "users_projects", map[string]interface{}{"user_id": 1, "project_id": projectID})
	}
	assertCanRead := func(t *testing.T, projectID int64, want bool) {
		s := db.NewSession()
		defer s.Close()
		canRead, _, err := (&Project{ID: projectID}).CanRead(s, &user.User{ID: 1})
		require.NoError(t, err)
		assert.Equal(t, want, canRead)
	}

	t.Run("no other access", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableLeavingSharedProjects(t, true)
		s := db.NewSession()
		defer s.Close()

		leave(t, s, 9)
		assertCanRead(t, 9, false)
	})
	t.Run("team access stays", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableLeavingSharedProjects(t, true)
		s := db.NewSession()
		defer s.Close()

		leave(t, s, 3)
		assertCanRead(t, 3, true)
		db.AssertExists(t, "team_projects", map[string]interface{}{"team_id": 1, "project_id": 3}, false)
		db.AssertExists(t, "users_projects", map[string]interface{}{"user_id": 2, "project_id": 3}, false)
	})
	t.Run("access through a parent project stays", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableLeavingSharedProjects(t, true)
		s := db.NewSession()
		defer s.Close()
		// project 25 is below project 27, which is shared with user1
		_, err := s.Insert(&ProjectUser{UserID: 1, ProjectID: 25, Permission: PermissionRead})
		require.NoError(t, err)

		leave(t, s, 25)
		assertCanRead(t, 25, true)
		db.AssertExists(t, "users_projects", map[string]interface{}{"user_id": 1, "project_id": 27}, false)
	})
}
