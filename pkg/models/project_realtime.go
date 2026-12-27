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
	"fmt"
	"slices"
	"strings"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/log"

	"xorm.io/xorm"
)

// ProjectsChangedEvent collects the projects touched by one transaction, for the websocket
// event project.changed. It is only dispatched with service.realtimeprojectevents enabled.
type ProjectsChangedEvent struct {
	ProjectIDs []int64 `json:"project_ids"`
	// FormerReaders are users who could read a project before the transaction changed who has access.
	FormerReaders map[int64][]int64 `json:"former_readers,omitempty"`
}

// Name defines the name of the event
func (*ProjectsChangedEvent) Name() string {
	return "project.changed"
}

// Merge adds the projects and former readers of another ProjectsChangedEvent.
func (e *ProjectsChangedEvent) Merge(other events.Event) {
	o, is := other.(*ProjectsChangedEvent)
	if !is {
		return
	}
	for _, id := range o.ProjectIDs {
		if !slices.Contains(e.ProjectIDs, id) {
			e.ProjectIDs = append(e.ProjectIDs, id)
		}
	}
	for projectID, userIDs := range o.FormerReaders {
		if e.FormerReaders == nil {
			e.FormerReaders = map[int64][]int64{}
		}
		all := slices.Concat(e.FormerReaders[projectID], userIDs)
		slices.Sort(all)
		e.FormerReaders[projectID] = slices.Compact(all)
	}
}

var projectChangedSubscribers func() []int64

// SetProjectChangedSubscribers registers who is currently listening for project.changed.
// Without it, users losing access to a project are not told.
func SetProjectChangedSubscribers(fn func() []int64) {
	projectChangedSubscribers = fn
}

// markProjectsChanged queues project.changed for these projects, to be sent after the commit of s.
func markProjectsChanged(s *xorm.Session, projectIDs ...int64) {
	queueProjectsChanged(s, projectIDs, nil)
}

// markTaskProjectChanged is markProjectsChanged for the project of a task.
func markTaskProjectChanged(s *xorm.Session, taskID int64) error {
	if !config.ServiceRealtimeProjectEvents.GetBool() {
		return nil
	}
	task, err := GetTaskByIDSimple(s, taskID)
	if err != nil {
		return err
	}
	markProjectsChanged(s, task.ProjectID)
	return nil
}

// markProjectsAccessChange is markProjectsChanged for changes which may take access away.
// Call it before the change, so the users who lose access are told as well.
func markProjectsAccessChange(s *xorm.Session, projectIDs ...int64) error {
	if !config.ServiceRealtimeProjectEvents.GetBool() || projectChangedSubscribers == nil {
		queueProjectsChanged(s, projectIDs, nil)
		return nil
	}
	readers, err := GetProjectReaders(s, projectIDs, projectChangedSubscribers())
	if err != nil {
		return err
	}
	queueProjectsChanged(s, projectIDs, readers)
	return nil
}

// markProjectSubtreeAccessChange is markProjectsAccessChange for a project and everything below it.
func markProjectSubtreeAccessChange(s *xorm.Session, projectID int64) error {
	if !config.ServiceRealtimeProjectEvents.GetBool() {
		return nil
	}
	subtree := []int64{}
	err := s.Table("project_ancestors").Cols("project_id").Where("ancestor_id = ?", projectID).Find(&subtree)
	if err != nil {
		return err
	}
	return markProjectsAccessChange(s, subtree...)
}

func markTeamProjectsChanged(s *xorm.Session, teamIDs ...int64) error {
	if !config.ServiceRealtimeProjectEvents.GetBool() {
		return nil
	}
	projectIDs, err := teamProjectIDs(s, teamIDs...)
	if err != nil {
		return err
	}
	markProjectsChanged(s, projectIDs...)
	return nil
}

func markTeamProjectsAccessChange(s *xorm.Session, teamIDs ...int64) error {
	if !config.ServiceRealtimeProjectEvents.GetBool() {
		return nil
	}
	projectIDs, err := teamProjectIDs(s, teamIDs...)
	if err != nil {
		return err
	}
	return markProjectsAccessChange(s, projectIDs...)
}

func queueProjectsChanged(s *xorm.Session, projectIDs []int64, formerReaders map[int64][]int64) {
	if !config.ServiceRealtimeProjectEvents.GetBool() {
		return
	}
	event := &ProjectsChangedEvent{}
	for _, id := range projectIDs {
		// pseudo projects like favorites and saved filters have ids below 1
		if id > 0 && !slices.Contains(event.ProjectIDs, id) {
			event.ProjectIDs = append(event.ProjectIDs, id)
		}
	}
	if len(event.ProjectIDs) == 0 {
		return
	}
	if len(formerReaders) > 0 {
		event.FormerReaders = formerReaders
	}
	events.DispatchOnCommitMerged(s, event)
}

// GetProjectReaders returns, per project, which of the given users can read it: as owner or through
// a user or team share, on the project itself or a parent. Trashed projects are included.
func GetProjectReaders(s *xorm.Session, projectIDs, userIDs []int64) (map[int64][]int64, error) {
	readers := map[int64][]int64{}
	if len(projectIDs) == 0 || len(userIDs) == 0 {
		return readers, nil
	}

	projectIn := "pa.project_id IN (" + placeholders(len(projectIDs)) + ")"
	userIn := " IN (" + placeholders(len(userIDs)) + ")"
	query := "SELECT pa.project_id, p.owner_id AS user_id FROM project_ancestors pa" +
		" INNER JOIN projects p ON p.id = pa.ancestor_id" +
		" WHERE " + projectIn + " AND p.owner_id" + userIn +
		" UNION SELECT pa.project_id, up.user_id FROM project_ancestors pa" +
		" INNER JOIN users_projects up ON up.project_id = pa.ancestor_id" +
		" WHERE " + projectIn + " AND up.user_id" + userIn + validGrant("up.permission") +
		" UNION SELECT pa.project_id, tm.user_id FROM project_ancestors pa" +
		" INNER JOIN team_projects tp ON tp.project_id = pa.ancestor_id" +
		" INNER JOIN team_members tm ON tm.team_id = tp.team_id" +
		" WHERE " + projectIn + " AND tm.user_id" + userIn + validGrant("tp.permission")

	args := make([]any, 0, 3*(len(projectIDs)+len(userIDs)))
	for range 3 {
		for _, id := range projectIDs {
			args = append(args, id)
		}
		for _, id := range userIDs {
			args = append(args, id)
		}
	}

	rows := []*struct {
		ProjectID int64 `xorm:"project_id"`
		UserID    int64 `xorm:"user_id"`
	}{}
	if err := s.SQL(query, args...).Find(&rows); err != nil {
		log.Errorf("Could not get readers of projects %v: %s", projectIDs, err)
		return nil, err
	}
	for _, row := range rows {
		readers[row.ProjectID] = append(readers[row.ProjectID], row.UserID)
	}
	return readers, nil
}

// validGrant leaves out grants outside the permission enum, which give no access (see getProjectAccess).
func validGrant(column string) string {
	return fmt.Sprintf(" AND %s BETWEEN %d AND %d", column, PermissionRead, PermissionAdmin)
}

func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}
