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
	"maps"
	"slices"

	"code.vikunja.io/api/pkg/web"

	"xorm.io/xorm"
)

// collectSubtaskTree returns the task and all subtasks below it the auth can read, breadth first
// with the root first. Unreadable subtasks are left out together with everything below them.
func collectSubtaskTree(s *xorm.Session, a web.Auth, rootID int64, maxTasks int) (ordered []*Task, err error) {
	root, err := GetTaskSimple(s, &Task{ID: rootID})
	if err != nil {
		return nil, err
	}
	accessible, err := accessibleProjectIDsCond(s, a, "`tasks`.`project_id`")
	if err != nil {
		return nil, err
	}

	ordered = []*Task{&root}
	visited := map[int64]bool{rootID: true}
	level := []int64{rootID}

	for len(level) > 0 {
		relations := []*TaskRelation{}
		err = s.In("task_id", level).
			And("relation_kind = ?", RelationKindSubtask).
			OrderBy("id asc").
			Find(&relations)
		if err != nil {
			return nil, err
		}

		childIDs := []int64{}
		for _, relation := range relations {
			if !visited[relation.OtherTaskID] {
				visited[relation.OtherTaskID] = true
				childIDs = append(childIDs, relation.OtherTaskID)
			}
		}
		if len(childIDs) == 0 {
			break
		}

		children := map[int64]*Task{}
		if err := s.In("id", childIDs).And(accessible).Find(&children); err != nil {
			return nil, err
		}

		level = level[:0]
		for _, id := range childIDs {
			if child, has := children[id]; has {
				ordered = append(ordered, child)
				level = append(level, id)
			}
		}
		if len(ordered) > maxTasks {
			return nil, ErrTaskDuplicateTooManyTasks{Max: maxTasks}
		}
	}

	return ordered, nil
}

// loadSubtaskTree returns the original followed by its subtasks with all details.
func loadSubtaskTree(s *xorm.Session, a web.Auth, original *Task) ([]*Task, error) {
	tree, err := collectSubtaskTree(s, a, original.ID, MaxTasksPerBulkUpdate)
	if err != nil {
		return nil, err
	}

	subtasks := make(map[int64]*Task, len(tree)-1)
	for _, t := range tree[1:] {
		subtasks[t.ID] = t
	}
	if len(subtasks) > 0 {
		// addMoreInfoToTasks may modify the map it gets
		if err := addMoreInfoToTasks(s, maps.Clone(subtasks), a, nil, nil); err != nil {
			return nil, err
		}
	}

	tree[0] = original
	return tree, nil
}

// copySubtaskRelations mirrors the parent and subtask relations between the copied tasks.
// Relations to tasks outside the copy are dropped.
func copySubtaskRelations(s *xorm.Session, doer web.Auth, newTaskIDs map[int64]int64) error {
	relations := []*TaskRelation{}
	err := s.In("task_id", slices.Collect(maps.Keys(newTaskIDs))).
		In("relation_kind", RelationKindSubtask, RelationKindParenttask).
		OrderBy("id asc").
		Find(&relations)
	if err != nil {
		return err
	}

	creator, err := GetUserOrLinkShareUser(s, doer)
	if err != nil {
		return err
	}

	for _, relation := range relations {
		otherTaskID, copied := newTaskIDs[relation.OtherTaskID]
		if !copied {
			continue
		}
		// One by one to keep the order of the original relations
		_, err = s.Insert(&TaskRelation{
			TaskID:       newTaskIDs[relation.TaskID],
			OtherTaskID:  otherTaskID,
			RelationKind: relation.RelationKind,
			CreatedByID:  creator.ID,
		})
		if err != nil {
			return err
		}
	}
	return nil
}
