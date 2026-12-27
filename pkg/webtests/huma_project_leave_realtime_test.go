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
	"net/http"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/models"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The user who leaves a project must still hear about it, so their client drops the project.
func TestProjectLeaveNotifiesFormerReader(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)

	leave := config.ServiceAllowLeavingSharedProjects.GetBool()
	realtime := config.ServiceRealtimeProjectEvents.GetBool()
	config.ServiceAllowLeavingSharedProjects.Set(true)
	config.ServiceRealtimeProjectEvents.Set(true)
	models.SetProjectChangedSubscribers(func() []int64 { return []int64{testuser1.ID} })
	t.Cleanup(func() {
		config.ServiceAllowLeavingSharedProjects.Set(leave)
		config.ServiceRealtimeProjectEvents.Set(realtime)
		models.SetProjectChangedSubscribers(nil)
	})
	events.ClearDispatchedEvents()

	rec := humaRequest(t, e, http.MethodDelete, "/api/v2/projects/9/users/user1", "", humaTokenFor(t, &testuser1), "")
	require.Equal(t, http.StatusNoContent, rec.Code, "body: %s", rec.Body.String())

	dispatched := events.GetDispatchedEvents((&models.ProjectsChangedEvent{}).Name())
	require.Len(t, dispatched, 1)
	event := dispatched[0].(*models.ProjectsChangedEvent)
	assert.Contains(t, event.ProjectIDs, int64(9))
	assert.Contains(t, event.FormerReaders[9], testuser1.ID)
}
