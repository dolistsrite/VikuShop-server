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
	"encoding/json"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/notifications"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Fixtures: project 11 is owned by user6 and shared with user1 as admin, so
// user1 can share it without being the owner. Project 1 is owned by user1.
// Team 1 has the members user1 and user2.
const (
	sharedProjectNotOwnedByDoer int64 = 11
	sharedProjectOwner          int64 = 6
	sharedProjectOwnedByDoer    int64 = 1
	shareDoer                   int64 = 1
	shareTeam                   int64 = 1
)

func enableProjectShareNotifications(t *testing.T) {
	t.Helper()
	config.ServiceNotifyOnProjectShare.Set(true)
	t.Cleanup(func() { config.ServiceNotifyOnProjectShare.Set(false) })
}

// shareProjectWithUser shares as shareDoer through the real model code and feeds the event
// it dispatched to the listener, like the event router would after the commit.
func shareProjectWithUser(t *testing.T, projectID int64, username string) {
	t.Helper()
	s := db.NewSession()
	defer s.Close()

	events.ClearDispatchedEvents()
	pu := &ProjectUser{ProjectID: projectID, Username: username, Permission: PermissionWrite}
	require.NoError(t, pu.Create(s, &user.User{ID: shareDoer}))
	require.NoError(t, s.Commit())
	events.DispatchPending(context.Background(), s)

	dispatched := events.GetDispatchedEvents((&ProjectSharedWithUserEvent{}).Name())
	require.Len(t, dispatched, 1)
	events.ClearDispatchedEvents()
	events.TestListener(t, dispatched[0], &SendProjectSharedWithUserNotification{})
}

func shareProjectWithTeam(t *testing.T, projectID, teamID int64) {
	t.Helper()
	s := db.NewSession()
	defer s.Close()

	events.ClearDispatchedEvents()
	tp := &TeamProject{ProjectID: projectID, TeamID: teamID, Permission: PermissionWrite}
	require.NoError(t, tp.Create(s, &user.User{ID: shareDoer}))
	require.NoError(t, s.Commit())
	events.DispatchPending(context.Background(), s)

	dispatched := events.GetDispatchedEvents((&ProjectSharedWithTeamEvent{}).Name())
	require.Len(t, dispatched, 1)
	events.ClearDispatchedEvents()
	events.TestListener(t, dispatched[0], &SendProjectSharedWithTeamNotification{})
}

func unshareProjectWithUser(t *testing.T, projectID, userID int64) {
	t.Helper()
	s := db.NewSession()
	defer s.Close()
	_, err := s.Where("project_id = ? AND user_id = ?", projectID, userID).Delete(&ProjectUser{})
	require.NoError(t, err)
	require.NoError(t, s.Commit())
}

// projectSharedPayloads returns the stored project.shared payloads of a user, oldest first.
func projectSharedPayloads(t *testing.T, userID int64) []map[string]any {
	t.Helper()
	s := db.NewSession()
	defer s.Close()

	rows := []*notifications.DatabaseNotification{}
	require.NoError(t, s.
		Where("notifiable_id = ? AND name = ?", userID, "project.shared").
		OrderBy("id ASC").
		Find(&rows))

	payloads := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		raw, err := json.Marshal(row.Notification)
		require.NoError(t, err)
		payload := map[string]any{}
		require.NoError(t, json.Unmarshal(raw, &payload))
		payloads = append(payloads, payload)
	}
	return payloads
}

func payloadID(t *testing.T, payload map[string]any, key string) int64 {
	t.Helper()
	obj, ok := payload[key].(map[string]any)
	require.True(t, ok, "payload must contain an object %q, got %v", key, payload[key])
	id, ok := obj["id"].(float64)
	require.True(t, ok, "%q must carry a numeric id", key)
	return int64(id)
}

func TestProjectSharedNotification_UserShare(t *testing.T) {
	t.Run("notifies the invited user", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectOwnedByDoer, "user2")

		payloads := projectSharedPayloads(t, 2)
		require.Len(t, payloads, 1)
		assert.Equal(t, "invitee", payloads[0]["recipient_role"])
		assert.Equal(t, sharedProjectOwnedByDoer, payloadID(t, payloads[0], "project"))
		assert.Equal(t, shareDoer, payloadID(t, payloads[0], "doer"))
		assert.Equal(t, int64(2), payloadID(t, payloads[0], "member"))
		assert.Nil(t, payloads[0]["team"], "a user share names no team")

		db.AssertExists(t, "notifications", map[string]any{
			"notifiable_id": 2,
			"name":          "project.shared",
			"project_id":    sharedProjectOwnedByDoer,
			"subject_id":    sharedProjectOwnedByDoer,
		}, false)
	})

	t.Run("dispatches notification.created for the websocket push", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectOwnedByDoer, "user2")

		created := events.GetDispatchedEvents((&notifications.NotificationCreatedEvent{}).Name())
		require.Len(t, created, 1)
		assert.Equal(t, int64(2), created[0].(*notifications.NotificationCreatedEvent).UserID)
	})

	t.Run("sends nothing while the switch is off", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		config.ServiceNotifyOnProjectShare.Set(false)

		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")

		assert.Empty(t, projectSharedPayloads(t, 2))
		assert.Empty(t, projectSharedPayloads(t, sharedProjectOwner))
		assert.Zero(t, events.CountDispatchedEvents((&notifications.NotificationCreatedEvent{}).Name()),
			"nothing may reach the websocket either")
	})

	t.Run("does not notify the doer sharing with themselves", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		events.TestListener(t, &ProjectSharedWithUserEvent{
			Project: &Project{ID: sharedProjectNotOwnedByDoer, Title: "Test11"},
			User:    &user.User{ID: shareDoer, Username: "user1"},
			Doer:    &user.User{ID: shareDoer, Username: "user1"},
		}, &SendProjectSharedWithUserNotification{})

		assert.Empty(t, projectSharedPayloads(t, shareDoer))
		assert.Empty(t, projectSharedPayloads(t, sharedProjectOwner),
			"nobody gained access, so the owner is not told either")
	})

	t.Run("does nothing without a doer", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		events.TestListener(t, &ProjectSharedWithUserEvent{
			Project: &Project{ID: sharedProjectNotOwnedByDoer, Title: "Test11"},
			User:    &user.User{ID: 2, Username: "user2"},
		}, &SendProjectSharedWithUserNotification{})

		assert.Empty(t, projectSharedPayloads(t, 2))
		assert.Empty(t, projectSharedPayloads(t, sharedProjectOwner))
	})
}

func TestProjectSharedNotification_TeamShare(t *testing.T) {
	t.Run("notifies every team member except the doer", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		// The doer is not the owner here, so only the doer rule can keep them out.
		shareProjectWithTeam(t, sharedProjectNotOwnedByDoer, shareTeam)

		payloads := projectSharedPayloads(t, 2)
		require.Len(t, payloads, 1)
		assert.Equal(t, "invitee", payloads[0]["recipient_role"])
		assert.Equal(t, sharedProjectNotOwnedByDoer, payloadID(t, payloads[0], "project"))
		assert.Equal(t, shareTeam, payloadID(t, payloads[0], "team"))
		assert.Nil(t, payloads[0]["member"], "a team share names the team, not a member")
		team := payloads[0]["team"].(map[string]any)
		assert.Equal(t, map[string]any{"id": float64(shareTeam), "name": "testteam1"}, team,
			"the team is stored as id and name only")

		assert.Empty(t, projectSharedPayloads(t, shareDoer), "the doer is a team member but shared it themselves")
	})

	t.Run("loads the members fresh instead of trusting the event", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		events.TestListener(t, &ProjectSharedWithTeamEvent{
			Project: &Project{ID: sharedProjectOwnedByDoer, Title: "Test1"},
			Team:    &Team{ID: shareTeam, Name: "testteam1", Members: []*TeamUser{{User: user.User{ID: 3}}}},
			Doer:    &user.User{ID: shareDoer, Username: "user1"},
		}, &SendProjectSharedWithTeamNotification{})

		assert.Len(t, projectSharedPayloads(t, 2), 1)
		assert.Empty(t, projectSharedPayloads(t, 3))
	})

	t.Run("gives the owner only the owner message", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)
		s := db.NewSession()
		_, err := s.Insert(&TeamMember{TeamID: shareTeam, UserID: sharedProjectOwner})
		require.NoError(t, err)
		require.NoError(t, s.Commit())
		_ = s.Close()

		shareProjectWithTeam(t, sharedProjectNotOwnedByDoer, shareTeam)

		ownerPayloads := projectSharedPayloads(t, sharedProjectOwner)
		require.Len(t, ownerPayloads, 1, "one owner message per share event, not one per member")
		assert.Equal(t, "owner", ownerPayloads[0]["recipient_role"])
		assert.Equal(t, shareTeam, payloadID(t, ownerPayloads[0], "team"))
		assert.Nil(t, ownerPayloads[0]["member"])

		memberPayloads := projectSharedPayloads(t, 2)
		require.Len(t, memberPayloads, 1)
		assert.Equal(t, "invitee", memberPayloads[0]["recipient_role"])
	})

	t.Run("sends nothing while the switch is off", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		config.ServiceNotifyOnProjectShare.Set(false)

		shareProjectWithTeam(t, sharedProjectNotOwnedByDoer, shareTeam)

		assert.Empty(t, projectSharedPayloads(t, 2))
		assert.Empty(t, projectSharedPayloads(t, sharedProjectOwner))
		assert.Zero(t, events.CountDispatchedEvents((&notifications.NotificationCreatedEvent{}).Name()),
			"nothing may reach the websocket either")
	})
}

// A bot gets access to every project it creates through a share with itself,
// while its owner owns the project. Neither may be notified about that.
func TestProjectSharedNotification_BotCreatesProject(t *testing.T) {
	db.LoadAndAssertFixtures(t)
	enableProjectShareNotifications(t)
	const (
		botID      int64 = 23
		botOwnerID int64 = 21
	)
	s := db.NewSession()
	defer s.Close()

	events.ClearDispatchedEvents()
	bot := &user.User{ID: botID, Username: "bot-owner-a-assistant", BotOwnerID: botOwnerID}
	project := &Project{Title: "created by a bot"}
	require.NoError(t, project.Create(s, bot))
	require.NoError(t, s.Commit())
	events.DispatchPending(context.Background(), s)
	require.Equal(t, botOwnerID, project.OwnerID, "the bot's owner owns the project")

	dispatched := events.GetDispatchedEvents((&ProjectSharedWithUserEvent{}).Name())
	require.Len(t, dispatched, 1, "creating the project shares it with the bot")
	events.ClearDispatchedEvents()
	events.TestListener(t, dispatched[0], &SendProjectSharedWithUserNotification{})

	assert.Empty(t, projectSharedPayloads(t, botOwnerID))
	assert.Empty(t, projectSharedPayloads(t, botID))
	assert.Zero(t, events.CountDispatchedEvents((&notifications.NotificationCreatedEvent{}).Name()))
}

func TestProjectSharedNotification_Owner(t *testing.T) {
	t.Run("tells the owner when someone else shares their project", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")

		ownerPayloads := projectSharedPayloads(t, sharedProjectOwner)
		require.Len(t, ownerPayloads, 1)
		assert.Equal(t, "owner", ownerPayloads[0]["recipient_role"])
		assert.Equal(t, shareDoer, payloadID(t, ownerPayloads[0], "doer"))
		assert.Equal(t, int64(2), payloadID(t, ownerPayloads[0], "member"))
		assert.Equal(t, sharedProjectNotOwnedByDoer, payloadID(t, ownerPayloads[0], "project"))

		inviteePayloads := projectSharedPayloads(t, 2)
		require.Len(t, inviteePayloads, 1)
		assert.Equal(t, "invitee", inviteePayloads[0]["recipient_role"])
	})

	t.Run("does not tell the owner about their own share", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectOwnedByDoer, "user2")
		shareProjectWithTeam(t, sharedProjectOwnedByDoer, 9)

		assert.Empty(t, projectSharedPayloads(t, shareDoer))
		assert.Len(t, projectSharedPayloads(t, 2), 1, "the invitee is still notified, once per project")
	})
}

func TestProjectSharedNotification_Duplicates(t *testing.T) {
	t.Run("skips a second unread message about the same invitee", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")
		unshareProjectWithUser(t, sharedProjectNotOwnedByDoer, 2)
		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")

		assert.Len(t, projectSharedPayloads(t, 2), 1)
		assert.Len(t, projectSharedPayloads(t, sharedProjectOwner), 1)
	})

	t.Run("still tells the owner about a different invitee", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")
		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user3")
		shareProjectWithTeam(t, sharedProjectNotOwnedByDoer, shareTeam)

		ownerPayloads := projectSharedPayloads(t, sharedProjectOwner)
		require.Len(t, ownerPayloads, 3)
		assert.Equal(t, int64(2), payloadID(t, ownerPayloads[0], "member"))
		assert.Equal(t, int64(3), payloadID(t, ownerPayloads[1], "member"))
		assert.Equal(t, shareTeam, payloadID(t, ownerPayloads[2], "team"))
		assert.Len(t, projectSharedPayloads(t, 3), 1)
		assert.Len(t, projectSharedPayloads(t, 2), 1,
			"an invitee gets one unread message per project, even through a direct and a team share")
	})

	t.Run("gives an invitee one unread message per project, not per project and invitee", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithTeam(t, sharedProjectNotOwnedByDoer, 9) // team 9 only holds user2
		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")

		payloads := projectSharedPayloads(t, 2)
		require.Len(t, payloads, 1)
		assert.Equal(t, int64(9), payloadID(t, payloads[0], "team"), "the first message stays")
		assert.Len(t, projectSharedPayloads(t, sharedProjectOwner), 2, "the owner still hears about both invitees")
	})

	t.Run("sends again once the earlier message was read", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		enableProjectShareNotifications(t)

		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")
		s := db.NewSession()
		require.NoError(t, notifications.MarkAllNotificationsAsRead(s, 2))
		require.NoError(t, s.Commit())
		_ = s.Close()
		unshareProjectWithUser(t, sharedProjectNotOwnedByDoer, 2)
		shareProjectWithUser(t, sharedProjectNotOwnedByDoer, "user2")

		assert.Len(t, projectSharedPayloads(t, 2), 2)
		assert.Len(t, projectSharedPayloads(t, sharedProjectOwner), 1, "the owner's message is still unread")
	})
}

func TestProjectSharedNotification_LinkShareTriggersNothing(t *testing.T) {
	db.LoadAndAssertFixtures(t)
	enableProjectShareNotifications(t)
	s := db.NewSession()
	defer s.Close()

	events.ClearDispatchedEvents()
	share := &LinkSharing{ProjectID: sharedProjectOwnedByDoer, Permission: PermissionWrite}
	require.NoError(t, share.Create(s, &user.User{ID: shareDoer}))
	require.NoError(t, s.Commit())
	events.DispatchPending(context.Background(), s)

	assert.Zero(t, events.CountDispatchedEvents((&ProjectSharedWithUserEvent{}).Name()))
	assert.Zero(t, events.CountDispatchedEvents((&ProjectSharedWithTeamEvent{}).Name()))
}

func TestProjectSharedNotification_ToMail(t *testing.T) {
	originalPublicURL := config.ServicePublicURL.GetString()
	t.Cleanup(func() { config.ServicePublicURL.Set(originalPublicURL) })
	config.ServicePublicURL.Set("https://vikunja.example.com/")

	evil := "![](https://evil.com/track.png)"
	for name, n := range map[string]*ProjectSharedNotification{
		"invitee": {
			Doer:          &user.User{ID: 1, Name: evil},
			Project:       &Project{ID: 11, Title: evil},
			Member:        &user.User{ID: 2, Username: "user2"},
			RecipientRole: ProjectSharedRecipientInvitee,
		},
		"owner with member": {
			Doer:          &user.User{ID: 1, Username: "user1"},
			Project:       &Project{ID: 11, Title: "Test11"},
			Member:        &user.User{ID: 2, Name: evil},
			RecipientRole: ProjectSharedRecipientOwner,
		},
		"owner with team": {
			Doer:          &user.User{ID: 1, Username: "user1"},
			Project:       &Project{ID: 11, Title: "Test11"},
			Team:          &ProjectSharedNotificationTeam{ID: 1, Name: evil},
			RecipientRole: ProjectSharedRecipientOwner,
		},
	} {
		t.Run(name, func(t *testing.T) {
			assert.NotEmpty(t, n.ToTitle("en"))

			opts, err := notifications.RenderMail(n.ToMail("en"), "en")
			require.NoError(t, err)
			assert.NotContains(t, opts.HTMLMessage, "<img src=\"https://evil.com")
			assert.NotContains(t, opts.HTMLMessage, `href="https://evil.com`)
			assert.Contains(t, opts.HTMLMessage, "https://vikunja.example.com/projects/11")
		})
	}

	t.Run("titles name the invitee for the owner", func(t *testing.T) {
		withMember := &ProjectSharedNotification{
			Doer:          &user.User{ID: 1, Username: "user1"},
			Project:       &Project{ID: 11, Title: "Groceries"},
			Member:        &user.User{ID: 2, Username: "user2"},
			RecipientRole: ProjectSharedRecipientOwner,
		}
		assert.Contains(t, withMember.ToTitle("en"), "user2")
		assert.Contains(t, withMember.ToTitle("en"), "Groceries")

		withTeam := &ProjectSharedNotification{
			Doer:          &user.User{ID: 1, Username: "user1"},
			Project:       &Project{ID: 11, Title: "Groceries"},
			Team:          &ProjectSharedNotificationTeam{ID: 1, Name: "Family"},
			RecipientRole: ProjectSharedRecipientOwner,
		}
		assert.Contains(t, withTeam.ToTitle("en"), "Family")
	})
}
