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

package e2etests

import (
	"context"
	"testing"
	"time"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/notifications"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func hasListener[T events.Listener](listeners []events.Listener) bool {
	for _, l := range listeners {
		if _, is := l.(T); is {
			return true
		}
	}
	return false
}

// The model tests call the listeners directly, so only this test notices a
// missing or misnamed registration.
func TestProjectSharedNotificationE2E(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	_, err := setupE2ETestEnv(ctx)
	require.NoError(t, err)
	config.ServiceNotifyOnProjectShare.Set(true)
	t.Cleanup(func() { config.ServiceNotifyOnProjectShare.Set(false) })

	assert.True(t, hasListener[*models.SendProjectSharedWithUserNotification](
		events.ListenersFor((&models.ProjectSharedWithUserEvent{}).Name())))
	assert.True(t, hasListener[*models.SendProjectSharedWithTeamNotification](
		events.ListenersFor((&models.ProjectSharedWithTeamEvent{}).Name())))

	// Project 1 is owned by user1; user3 cannot read it yet.
	s := db.NewSession()
	share := &models.ProjectUser{ProjectID: 1, Username: "user3", Permission: models.PermissionRead}
	require.NoError(t, share.Create(s, &user.User{ID: 1}))
	require.NoError(t, s.Commit())
	_ = s.Close()
	events.DispatchPending(ctx, s)

	require.Eventually(t, func() bool {
		check := db.NewSession()
		defer check.Close()
		count, err := check.
			Where("notifiable_id = ? AND name = ? AND project_id = ?", 3, "project.shared", 1).
			Count(&notifications.DatabaseNotification{})
		return err == nil && count == 1
	}, 10*time.Second, 50*time.Millisecond, "the invitee must be notified through the real event router")
}
