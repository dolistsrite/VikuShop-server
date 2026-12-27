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
	"encoding/json"
	"slices"

	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/models"

	"github.com/ThreeDotsLabs/watermill/message"
)

const projectChangedEvent = "project.changed"

// projectChangedPayload deliberately carries no content: clients fetch what they may see.
type projectChangedPayload struct {
	ProjectID int64 `json:"project_id"`
}

// ProjectChangedListener tells connected users which of their projects changed.
type ProjectChangedListener struct{}

// Name returns the unique name for this listener.
func (l *ProjectChangedListener) Name() string {
	return "websocket.project.changed"
}

// Handle sends one message per project to everyone who can read it or just lost that.
func (l *ProjectChangedListener) Handle(msg *message.Message) error {
	event := &models.ProjectsChangedEvent{}
	if err := json.Unmarshal(msg.Payload, event); err != nil {
		return err
	}

	h := GetHub()
	if h == nil {
		return nil
	}
	connected := h.SubscribedUserIDs(projectChangedEvent)
	if len(connected) == 0 {
		return nil
	}

	s := db.NewSession()
	defer s.Close()

	readers, err := models.GetProjectReaders(s, event.ProjectIDs, connected)
	if err != nil {
		return err
	}

	for _, projectID := range event.ProjectIDs {
		userIDs := slices.Concat(readers[projectID], event.FormerReaders[projectID])
		slices.Sort(userIDs)
		for _, userID := range slices.Compact(userIDs) {
			h.PublishForUser(userID, projectChangedEvent, projectChangedPayload{ProjectID: projectID})
		}
	}
	return nil
}
