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

package websocket

import (
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/models"

	"github.com/stretchr/testify/assert"
)

func projectConn(userID int64) *Connection {
	return &Connection{
		userID:        userID,
		subscriptions: map[string]bool{"project.changed": true},
		send:          make(chan OutgoingMessage, 16),
	}
}

func received(conn *Connection) (projectIDs []int64) {
	for len(conn.send) > 0 {
		msg := <-conn.send
		projectIDs = append(projectIDs, msg.Data.(projectChangedPayload).ProjectID)
	}
	return
}

func TestProjectChangedSwitch(t *testing.T) {
	assert.False(t, isValidEvent("project.changed"), "off by default")

	config.ServiceRealtimeProjectEvents.Set(true)
	defer config.ServiceRealtimeProjectEvents.Set(false)
	assert.True(t, isValidEvent("project.changed"))
}

func TestSubscribedUserIDs(t *testing.T) {
	h := NewHub()
	h.Register(projectConn(1))
	h.Register(projectConn(1))
	h.Register(timerConn(2))

	assert.Equal(t, []int64{1}, h.SubscribedUserIDs("project.changed"))
}

// Fixtures: project 3 is owned by user3 and shared with user1 directly and via team 1,
// whose members are user1 and user2.
func TestProjectChangedListener(t *testing.T) {
	handle := func(t *testing.T, ev *models.ProjectsChangedEvent) {
		events.TestListener(t, ev, &ProjectChangedListener{})
	}

	t.Run("sends one message per project to the connected readers only", func(t *testing.T) {
		setupDBTest(t)
		InitHub()
		owner, reader, stranger := projectConn(3), projectConn(1), projectConn(13)
		for _, c := range []*Connection{owner, reader, stranger} {
			GetHub().Register(c)
		}

		handle(t, &models.ProjectsChangedEvent{ProjectIDs: []int64{3, 1}})

		assert.Equal(t, []int64{3}, received(owner))
		assert.ElementsMatch(t, []int64{3, 1}, received(reader))
		assert.Empty(t, received(stranger))
	})

	t.Run("a removed user gets one last message", func(t *testing.T) {
		setupDBTest(t)
		InitHub()
		removed := projectConn(13)
		GetHub().Register(removed)

		handle(t, &models.ProjectsChangedEvent{
			ProjectIDs:    []int64{3},
			FormerReaders: map[int64][]int64{3: {13}},
		})
		assert.Equal(t, []int64{3}, received(removed))
	})

	t.Run("a former reader who still has access gets one message", func(t *testing.T) {
		setupDBTest(t)
		InitHub()
		conn := projectConn(1)
		GetHub().Register(conn)

		handle(t, &models.ProjectsChangedEvent{
			ProjectIDs:    []int64{3},
			FormerReaders: map[int64][]int64{3: {1}},
		})

		assert.Equal(t, []int64{3}, received(conn))
	})

	t.Run("an unknown project does not fail", func(t *testing.T) {
		setupDBTest(t)
		InitHub()
		GetHub().Register(projectConn(1))

		handle(t, &models.ProjectsChangedEvent{ProjectIDs: []int64{999999}})
	})
}
