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

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
)

var (
	realtimeOwner  = &user.User{ID: 1, Username: "user1"}
	realtimeMember = &user.User{ID: 2, Username: "user2"}
)

func switchRealtimeProjectEventsOn(t *testing.T, connected ...int64) {
	t.Helper()
	config.ServiceRealtimeProjectEvents.Set(true)
	SetProjectChangedSubscribers(func() []int64 { return connected })
	t.Cleanup(func() {
		config.ServiceRealtimeProjectEvents.Set(false)
		SetProjectChangedSubscribers(nil)
	})
}

func enableRealtimeProjectEvents(t *testing.T, connected ...int64) *xorm.Session {
	t.Helper()
	switchRealtimeProjectEventsOn(t, connected...)
	db.LoadAndAssertFixtures(t)
	s := db.NewSession()
	t.Cleanup(func() { s.Close() })
	return s
}

// runProjectChange commits fn and returns the project.changed event it caused, nil if none.
func runProjectChange(t *testing.T, s *xorm.Session, fn func() error) *ProjectsChangedEvent {
	t.Helper()
	// whatever the setup queued is not part of the change under test
	events.CleanupPending(s)
	require.NoError(t, s.Begin())
	require.NoError(t, fn())
	require.NoError(t, s.Commit())
	events.ClearDispatchedEvents()
	events.DispatchPending(t.Context(), s)

	dispatched := events.GetDispatchedEvents((&ProjectsChangedEvent{}).Name())
	if len(dispatched) == 0 {
		return nil
	}
	require.Len(t, dispatched, 1, "one event per transaction")
	return dispatched[0].(*ProjectsChangedEvent)
}

func realtimeProject(t *testing.T, s *xorm.Session, title string, parentID int64) *Project {
	t.Helper()
	p := &Project{Title: title}
	if parentID != 0 {
		p.ParentProjectID = &parentID
	}
	require.NoError(t, p.Create(s, realtimeOwner))
	return p
}

func realtimeTask(t *testing.T, s *xorm.Session, projectID int64) *Task {
	t.Helper()
	task := &Task{Title: "realtime", ProjectID: projectID}
	require.NoError(t, task.Create(s, realtimeOwner))
	return task
}

func realtimeShare(t *testing.T, s *xorm.Session, projectID int64) {
	t.Helper()
	share := &ProjectUser{ProjectID: projectID, Username: realtimeMember.Username, Permission: PermissionWrite}
	require.NoError(t, share.Create(s, realtimeOwner))
}

func realtimeTeam(t *testing.T, s *xorm.Session, projectID int64) *Team {
	t.Helper()
	team := &Team{Name: "realtime"}
	require.NoError(t, team.Create(s, realtimeOwner))
	if projectID != 0 {
		require.NoError(t, (&TeamProject{TeamID: team.ID, ProjectID: projectID}).Create(s, realtimeOwner))
	}
	return team
}

func TestProjectsChangedEventCollection(t *testing.T) {
	t.Run("switch off collects nothing", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		config.ServiceRealtimeProjectEvents.Set(false)

		ev := runProjectChange(t, s, func() error {
			return (&Task{Title: "x", ProjectID: 1}).Create(s, realtimeOwner)
		})
		assert.Nil(t, ev)
	})

	t.Run("switch off collects nothing on permanent deletion", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeOwner.ID)
		config.ServiceRealtimeProjectEvents.Set(false)
		p := realtimeProject(t, s, "purge", 0)
		require.NoError(t, p.Delete(s, realtimeOwner))

		ev := runProjectChange(t, s, func() error { return p.DeletePermanently(s, realtimeOwner) })
		assert.Nil(t, ev)
	})

	t.Run("switch off does not touch the database for a subtree", func(t *testing.T) {
		// a nil session panics on the first query
		require.NoError(t, markProjectSubtreeAccessChange(nil, 1))
	})

	t.Run("a rollback sends nothing", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		require.NoError(t, s.Begin())
		require.NoError(t, (&Task{Title: "x", ProjectID: 1}).Create(s, realtimeOwner))
		require.NoError(t, s.Rollback())
		events.CleanupPending(s)
		events.ClearDispatchedEvents()
		events.DispatchPending(t.Context(), s)

		assert.Empty(t, events.GetDispatchedEvents((&ProjectsChangedEvent{}).Name()))
	})

	t.Run("many changes in one transaction name each project once", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)

		ev := runProjectChange(t, s, func() error {
			for _, projectID := range []int64{1, 1, 1} {
				if err := (&Task{Title: "x", ProjectID: projectID}).Create(s, realtimeOwner); err != nil {
					return err
				}
			}
			return nil
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)
	})

	t.Run("task update", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		task := realtimeTask(t, s, 1)

		ev := runProjectChange(t, s, func() error {
			task.Done = true
			return task.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)
	})

	t.Run("relation names both projects, on create and delete", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		other := realtimeProject(t, s, "other", 0)
		task := realtimeTask(t, s, 1)
		otherTask := realtimeTask(t, s, other.ID)
		rel := &TaskRelation{TaskID: task.ID, OtherTaskID: otherTask.ID, RelationKind: RelationKindRelated}

		ev := runProjectChange(t, s, func() error { return rel.Create(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.ElementsMatch(t, []int64{1, other.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return rel.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.ElementsMatch(t, []int64{1, other.ID}, ev.ProjectIDs)
	})

	t.Run("moving a task names the old and the new project", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		other := realtimeProject(t, s, "other", 0)
		task := realtimeTask(t, s, 1)

		ev := runProjectChange(t, s, func() error {
			task.ProjectID = other.ID
			return task.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.ElementsMatch(t, []int64{1, other.ID}, ev.ProjectIDs)
	})

	t.Run("kanban move", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)

		ev := runProjectChange(t, s, func() error {
			return (&TaskBucket{TaskID: 1, BucketID: 3, ProjectViewID: 4, ProjectID: 1}).Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)
	})

	t.Run("sorting", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)

		ev := runProjectChange(t, s, func() error {
			return (&TaskPosition{TaskID: 1, ProjectViewID: 1, Position: 4242}).Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)
	})

	t.Run("project created, changed, deleted and restored", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		p := &Project{Title: "new"}

		ev := runProjectChange(t, s, func() error { return p.Create(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error {
			p.Title = "renamed"
			return p.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return p.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return p.Restore(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)
	})

	t.Run("archiving names the sub-projects too", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		parent := realtimeProject(t, s, "parent", 0)
		child := realtimeProject(t, s, "child", parent.ID)

		ev := runProjectChange(t, s, func() error {
			parent.IsArchived = true
			return parent.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.ElementsMatch(t, []int64{parent.ID, child.ID}, ev.ProjectIDs)
	})

	t.Run("moving a project remembers who could read it before", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeOwner.ID, realtimeMember.ID)
		parent := realtimeProject(t, s, "parent", 0)
		child := realtimeProject(t, s, "child", parent.ID)
		realtimeShare(t, s, parent.ID)

		ev := runProjectChange(t, s, func() error {
			top := int64(0)
			child.ParentProjectID = &top
			return child.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{child.ID}, ev.ProjectIDs)
		assert.Contains(t, ev.FormerReaders[child.ID], realtimeMember.ID)
	})

	t.Run("share created, changed and removed", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeMember.ID)
		p := realtimeProject(t, s, "shared", 0)
		share := &ProjectUser{ProjectID: p.ID, Username: realtimeMember.Username}

		ev := runProjectChange(t, s, func() error { return share.Create(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error {
			share.Permission = PermissionWrite
			return share.Update(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return share.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])
	})

	t.Run("team share removed", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeMember.ID)
		p := realtimeProject(t, s, "team", 0)
		team := realtimeTeam(t, s, p.ID)
		require.NoError(t, (&TeamMember{TeamID: team.ID, Username: realtimeMember.Username}).Create(s, realtimeOwner))

		ev := runProjectChange(t, s, func() error {
			return (&TeamProject{TeamID: team.ID, ProjectID: p.ID}).Delete(s, realtimeOwner)
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])
	})

	t.Run("team member added and removed, team deleted", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeMember.ID)
		p := realtimeProject(t, s, "team", 0)
		team := realtimeTeam(t, s, p.ID)
		member := &TeamMember{TeamID: team.ID, Username: realtimeMember.Username}

		ev := runProjectChange(t, s, func() error { return member.Create(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return member.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])

		require.NoError(t, member.Create(s, realtimeOwner))
		ev = runProjectChange(t, s, func() error { return team.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])
	})

	t.Run("team sync removal", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeMember.ID)
		p := realtimeProject(t, s, "team", 0)
		team := realtimeTeam(t, s, p.ID)
		require.NoError(t, (&TeamMember{TeamID: team.ID, Username: realtimeMember.Username}).Create(s, realtimeOwner))

		ev := runProjectChange(t, s, func() error {
			return removeUserFromTeams(s, realtimeMember, []int64{team.ID})
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])
	})

	t.Run("task deleted and restored", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		task := realtimeTask(t, s, 1)

		ev := runProjectChange(t, s, func() error { return task.Delete(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)

		ev = runProjectChange(t, s, func() error { return task.Restore(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{1}, ev.ProjectIDs)
	})

	t.Run("task reference added, changed and removed", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		task := realtimeTask(t, s, 1)
		ref := &TaskReference{TaskID: task.ID, URL: "https://example.com/offer", Title: "offer"}

		for _, change := range []func() error{
			func() error { return ref.Update(s, realtimeOwner) },
			func() error {
				ref.Title = "changed"
				return ref.Update(s, realtimeOwner)
			},
			func() error { return ref.Delete(s, realtimeOwner) },
		} {
			ev := runProjectChange(t, s, change)
			require.NotNil(t, ev)
			assert.Equal(t, []int64{1}, ev.ProjectIDs)
		}
	})

	t.Run("re-sending an unchanged task reference reports nothing", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		task := realtimeTask(t, s, 1)
		send := func() error {
			return (&TaskReference{TaskID: task.ID, URL: "https://example.com/offer", Title: "offer"}).Update(s, realtimeOwner)
		}
		require.NotNil(t, runProjectChange(t, s, send))

		assert.Nil(t, runProjectChange(t, s, send))
	})

	t.Run("joining a team through team sync", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t)
		p := realtimeProject(t, s, "sso", 0)
		team := &Team{Name: "sso", ExternalID: "ext-realtime", Issuer: "https://issuer.example", CreatedByID: realtimeOwner.ID}
		_, err := s.Insert(team)
		require.NoError(t, err)
		_, err = s.Insert(&TeamProject{TeamID: team.ID, ProjectID: p.ID})
		require.NoError(t, err)

		ev := runProjectChange(t, s, func() error {
			return SyncExternalTeamsForUser(s, realtimeMember, []*Team{{Name: "sso", ExternalID: "ext-realtime"}}, "https://issuer.example", "")
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{p.ID}, ev.ProjectIDs)
	})

	t.Run("joining a team through an invite link", func(t *testing.T) {
		s, _ := inviteLinkSetup(t)
		switchRealtimeProjectEventsOn(t)

		ev := runProjectChange(t, s, func() error {
			_, err := RegisterUserViaInviteLink(s, "unlimited", &user.User{Username: "realtimeinvitee", Email: "realtimeinvitee@example.com", Password: "12345678"})
			return err
		})
		require.NotNil(t, ev)
		// project 3 is shared with team 1, the team of the link
		assert.Contains(t, ev.ProjectIDs, int64(3))
	})

	t.Run("owner change", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeOwner.ID)
		p := realtimeProject(t, s, "owned", 0)

		ev := runProjectChange(t, s, func() error {
			_, err := ReassignProjectOwner(s, realtimeOwner, p.ID, realtimeMember.ID)
			return err
		})
		require.NotNil(t, ev)
		assert.Equal(t, []int64{realtimeOwner.ID}, ev.FormerReaders[p.ID])
	})

	t.Run("purging a project remembers its readers", func(t *testing.T) {
		s := enableRealtimeProjectEvents(t, realtimeMember.ID)
		p := realtimeProject(t, s, "purge", 0)
		realtimeShare(t, s, p.ID)
		require.NoError(t, p.Delete(s, realtimeOwner))

		ev := runProjectChange(t, s, func() error { return p.DeletePermanently(s, realtimeOwner) })
		require.NotNil(t, ev)
		assert.Equal(t, []int64{realtimeMember.ID}, ev.FormerReaders[p.ID])
	})
}

func TestGetProjectReaders(t *testing.T) {
	db.LoadAndAssertFixtures(t)
	s := db.NewSession()
	defer s.Close()

	owned := realtimeProject(t, s, "owned", 0)
	child := realtimeProject(t, s, "child", owned.ID)
	grandchild := realtimeProject(t, s, "grandchild", child.ID)
	realtimeShare(t, s, child.ID)
	team := realtimeTeam(t, s, owned.ID)
	require.NoError(t, (&TeamMember{TeamID: team.ID, Username: "user3"}).Create(s, realtimeOwner))
	events.CleanupPending(s)

	all := []int64{1, 2, 3, 4}
	check := func() {
		readers, err := GetProjectReaders(s, []int64{owned.ID, grandchild.ID}, all)
		require.NoError(t, err)
		// owner and team share on the parent; the user share on the child only reaches downwards
		assert.ElementsMatch(t, []int64{1, 3}, readers[owned.ID])
		assert.ElementsMatch(t, []int64{1, 2, 3}, readers[grandchild.ID])
	}
	check()

	readers, err := GetProjectReaders(s, []int64{grandchild.ID}, []int64{2, 4})
	require.NoError(t, err)
	assert.Equal(t, []int64{2}, readers[grandchild.ID], "only asked users")

	readers, err = GetProjectReaders(s, []int64{grandchild.ID}, nil)
	require.NoError(t, err)
	assert.Empty(t, readers)

	invalid := realtimeProject(t, s, "invalid grants", 0)
	_, err = s.Insert(&ProjectUser{ProjectID: invalid.ID, UserID: 2, Permission: 7})
	require.NoError(t, err)
	_, err = s.Insert(&TeamProject{ProjectID: invalid.ID, TeamID: team.ID, Permission: -1})
	require.NoError(t, err)
	readers, err = GetProjectReaders(s, []int64{invalid.ID}, all)
	require.NoError(t, err)
	assert.Equal(t, []int64{1}, readers[invalid.ID], "grants outside the permission enum are no grants")

	require.NoError(t, owned.Delete(s, realtimeOwner))
	events.CleanupPending(s)
	check()
}
