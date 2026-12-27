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
	"code.vikunja.io/api/pkg/web"

	"xorm.io/builder"
	"xorm.io/xorm"
)

// autoCompleteParentTasks keeps the parent task(s) of a subtask in sync when
// service.autodoneparenttask is enabled:
//   - a subtask that just went from open to done marks its parent done if every subtask of
//     that parent is done now,
//   - a subtask that just went from done to open reopens its parent if that is done.
//
// It is a no-op unless the done state of the subtask actually changed in this update. This is
// deliberate: manually reopening a parent whose subtasks are all done must not close it again,
// which only holds because the check is bound to the subtask transition.
//
// A parent is left untouched, without an error, if the doer has no write access to its
// project, the project is archived or in the trash or, when completing, if it is already done or a repeating task (completing it would
// reschedule it, which must be an explicit user action).
//
// A kanban bucket limit which leaves no room for the parent fails the whole change.
//
// The parent is changed through updateSingleTask, so done_at, buckets, the task updated
// event (and with it webhooks) behave exactly like a manual update, and the change cascades
// to the next level up. All API paths (v1, v2, bulk) end up in updateSingleTaskInViews.
func autoCompleteParentTasks(s *xorm.Session, a web.Auth, subtask *Task, wasDone bool) error {
	if !config.ServiceAutoDoneParentTask.GetBool() || wasDone == subtask.Done {
		return nil
	}

	relations := []*TaskRelation{}
	err := s.Where("task_id = ? AND relation_kind = ?", subtask.ID, RelationKindParenttask).Find(&relations)
	if err != nil {
		return err
	}

	for _, rel := range relations {
		if err := syncParentTask(s, a, rel.OtherTaskID, subtask.Done); err != nil {
			return err
		}
	}
	return nil
}

// reopenParentForNewSubtask reopens a done parent task, and its done ancestors, when
// service.autodoneparenttask is enabled and an open task becomes its subtask.
func reopenParentForNewSubtask(s *xorm.Session, a web.Auth, rel *TaskRelation) error {
	if !config.ServiceAutoDoneParentTask.GetBool() {
		return nil
	}

	parentID, childID, isHierarchy := rel.hierarchyEdge()
	if !isHierarchy {
		return nil
	}

	child, err := GetTaskSimple(s, &Task{ID: childID})
	if err != nil {
		return err
	}
	if child.Done {
		return nil
	}
	return syncParentTask(s, a, parentID, false)
}

func syncParentTask(s *xorm.Session, a web.Auth, parentID int64, subtaskDone bool) error {
	parent, err := GetTaskSimple(s, &Task{ID: parentID})
	if err != nil {
		if IsErrTaskDoesNotExist(err) {
			return nil
		}
		return err
	}
	if subtaskDone {
		return completeParentIfAllDone(s, a, &parent)
	}
	if !parent.Done {
		return nil
	}
	return updateParentDone(s, a, &parent, false)
}

func completeParentIfAllDone(s *xorm.Session, a web.Auth, parent *Task) error {
	if parent.Done || parent.isRepeating() {
		return nil
	}

	open, err := s.Table("task_relations").
		Join("INNER", "tasks", "tasks.id = task_relations.other_task_id").
		Where(builder.Eq{"task_relations.task_id": parent.ID, "task_relations.relation_kind": RelationKindSubtask, "tasks.done": false}).
		And(taskNotDeletedCond("tasks")).
		Exist()
	if err != nil {
		return err
	}
	if open {
		return nil
	}

	return updateParentDone(s, a, parent, true)
}

func updateParentDone(s *xorm.Session, a web.Auth, parent *Task, done bool) error {
	project := &Project{ID: parent.ProjectID}
	// Checked up front: CanWrite reports these as errors, which would fail the subtask update,
	// and lets instance admins write to archived projects.
	err := project.CheckIsArchived(s)
	if IsErrProjectIsArchived(err) || IsErrProjectDoesNotExist(err) {
		// A trashed project does not exist for this lookup.
		return nil
	}
	if err != nil {
		return err
	}

	can, err := project.CanWrite(s, a)
	if err != nil {
		return err
	}
	if !can {
		return nil
	}

	return (&Task{ID: parent.ID, Done: done}).updateSingleTask(s, a, []string{"done"})
}
