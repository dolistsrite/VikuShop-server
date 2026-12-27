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
	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/user"
	"code.vikunja.io/api/pkg/web"
	"xorm.io/xorm"
)

// CanCreate checks if the user can create a new user <-> project relation
func (lu *ProjectUser) CanCreate(s *xorm.Session, a web.Auth) (bool, error) {
	return lu.canDoProjectUser(s, a)
}

// CanDelete checks if the user can delete a user <-> project relation
func (lu *ProjectUser) CanDelete(s *xorm.Session, a web.Auth) (bool, error) {
	can, err := lu.canDoProjectUser(s, a)
	if err != nil || can {
		return can, err
	}

	leaving, err := lu.canLeaveProject(s, a)
	if leaving {
		// Deleting link shares needs admin permissions, which the leaving user does not have.
		lu.AccessLossCleanup.RevokeLinkShares = false
	}
	return leaving, err
}

// CanUpdate checks if the user can update a user <-> project relation
func (lu *ProjectUser) CanUpdate(s *xorm.Session, a web.Auth) (bool, error) {
	return lu.canDoProjectUser(s, a)
}

func (lu *ProjectUser) canDoProjectUser(s *xorm.Session, a web.Auth) (bool, error) {
	// Link shares aren't allowed to do anything
	if _, is := a.(*LinkSharing); is {
		return false, nil
	}

	// Get the project and check if the user has write access on it
	l := Project{ID: lu.ProjectID}
	return l.IsAdmin(s, a)
}

// canLeaveProject checks if the user removes their own share, which does not need admin permissions.
// If they lose access by leaving, their own webhooks there are deleted, as when an admin removes them.
func (lu *ProjectUser) canLeaveProject(s *xorm.Session, a web.Auth) (bool, error) {
	if !config.ServiceAllowLeavingSharedProjects.GetBool() {
		return false, nil
	}

	// Link share ids overlap with user ids, so only real users may pass.
	u, is := a.(*user.User)
	if !is {
		return false, nil
	}

	return s.Table("users_projects").
		Join("INNER", "users", "users.id = users_projects.user_id").
		Where("users_projects.project_id = ? AND users.id = ? AND users.username = ?", lu.ProjectID, u.ID, lu.Username).
		Exist()
}
