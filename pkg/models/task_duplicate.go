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

	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/user"
	"code.vikunja.io/api/pkg/web"

	"xorm.io/xorm"
)

// TaskDuplicate holds everything needed to duplicate a task
type TaskDuplicate struct {
	// The task id of the task to duplicate
	TaskID int64 `json:"-" param:"projecttask"`

	// The project the copy is created in. 0 means the project of the original task.
	TargetProjectID int64 `json:"target_project_id,omitempty" doc:"The project to create the copy in. Omit or set to 0 to copy into the project of the original task. Needs write access to that project."`
	// Also copy all subtasks the user can read.
	WithSubtasks bool `json:"with_subtasks,omitempty" doc:"Also copy all subtasks, recursively, including ones from other projects the user can read. At most 250 tasks can be copied at once."`
	// Also copy the comments with their authors and dates.
	WithComments bool `json:"with_comments,omitempty" doc:"Also copy the comments, keeping their author and dates. Nobody is notified about them."`
	// Keep the done state instead of creating an open copy.
	KeepDone bool `json:"keep_done,omitempty" doc:"Copy the done state and done date of the original. By default the copy is open."`
	// Whether to create the "copied from" relation. nil means true.
	LinkOriginal *bool `json:"link_original,omitempty" doc:"Whether to relate the copy to the original with a \"copied from\" relation. Defaults to true. When false the copy is independent of the original."`

	// The duplicated task
	Task *Task `json:"duplicated_task,omitempty" readOnly:"true" doc:"The newly created duplicate task, populated by the server in the response."`

	web.Permissions `json:"-"`
	web.CRUDable    `json:"-"`
}

func (td *TaskDuplicate) targetProjectID(original *Task) int64 {
	if td.TargetProjectID != 0 {
		return td.TargetProjectID
	}
	return original.ProjectID
}

// independent reports whether the copy must not depend on the original.
func (td *TaskDuplicate) independent() bool {
	return td.LinkOriginal != nil && !*td.LinkOriginal
}

// usesOptions reports whether any opt-in field changes the plain duplicate.
func (td *TaskDuplicate) usesOptions(original *Task) bool {
	return td.targetProjectID(original) != original.ProjectID || td.KeepDone || td.independent() || td.WithSubtasks || td.WithComments
}

// CanCreate checks if a user has the permission to duplicate a task
func (td *TaskDuplicate) CanCreate(s *xorm.Session, a web.Auth) (canCreate bool, err error) {
	// Need read access on the original task
	originalTask := &Task{ID: td.TaskID}
	canRead, _, err := originalTask.CanRead(s, a)
	if err != nil || !canRead {
		return canRead, err
	}

	// Need write access on the project to create tasks in it
	p := &Project{ID: td.targetProjectID(originalTask)}
	return p.CanWrite(s, a)
}

// Create duplicates a task
// @Summary Duplicate a task
// @Description Copies a task with all its properties (labels, assignees, attachments, references, reminders) into the same project. Creates a "copied from" relation between the new and original task. The optional body changes this: target_project_id copies into another project (assignees without access to it are skipped), with_subtasks also copies all readable subtasks (at most 250 tasks), with_comments copies the comments with their authors and dates, keep_done keeps the done state and link_original=false makes an independent copy without the relation, whose attachment urls point to the copied attachments.
// @tags task
// @Accept json
// @Produce json
// @Security JWTKeyAuth
// @Param taskID path int true "The task ID to duplicate"
// @Param options body models.TaskDuplicate false "Options for the copy"
// @Success 201 {object} models.TaskDuplicate "The duplicated task."
// @Failure 400 {object} web.HTTPError "The task has too many subtasks to copy them at once."
// @Failure 403 {object} web.HTTPError "The user does not have access to the task or the target project."
// @Failure 500 {object} models.Message "Internal error"
// @Router /tasks/{taskID}/duplicate [put]
func (td *TaskDuplicate) Create(s *xorm.Session, doer web.Auth) (err error) {
	views, err := td.lockForDuplicate(s, doer)
	if err != nil {
		return err
	}

	// Get the original task with all details
	originalTask := &Task{ID: td.TaskID}
	err = originalTask.ReadOne(s, doer)
	if err != nil {
		return err
	}

	target := td.targetProjectID(originalTask)
	// Views of another project must never receive the copy
	views = slices.DeleteFunc(views, func(view *ProjectView) bool {
		return view.ProjectID != target
	})

	originals := []*Task{originalTask}
	if td.WithSubtasks {
		originals, err = loadSubtaskTree(s, doer, originalTask)
		if err != nil {
			return err
		}
	}

	filterAssignees := td.usesOptions(originalTask)
	copies := make([]*Task, 0, len(originals))
	for _, original := range originals {
		assignees := original.Assignees
		if filterAssignees {
			// Assigning someone without access to the target would fail the whole copy
			assignees, err = assigneesWithAccess(s, assignees, target)
			if err != nil {
				return err
			}
		}
		copies = append(copies, td.newCopy(original, target, assignees))
	}

	err = unwrapBulkCreateError(createTasksInViews(s, target, copies, doer, true, true, false, views))
	if err != nil {
		return err
	}
	newTask := copies[0]

	newTaskIDs := make(map[int64]int64, len(originals))
	oldTaskIDs := make([]int64, 0, len(originals))
	covers := make(map[int64]int64, len(originals))
	for i, original := range originals {
		newTaskIDs[original.ID] = copies[i].ID
		oldTaskIDs = append(oldTaskIDs, original.ID)
		covers[original.ID] = original.CoverImageAttachmentID
	}

	// Duplicate labels
	labelTasks := []*LabelTask{}
	err = s.In("task_id", oldTaskIDs).Find(&labelTasks)
	if err != nil {
		return err
	}
	for _, lt := range labelTasks {
		lt.ID = 0
		lt.TaskID = newTaskIDs[lt.TaskID]
	}
	if len(labelTasks) > 0 {
		if _, err := s.Insert(&labelTasks); err != nil {
			return err
		}
	}

	newAttachmentIDs, err := duplicateTaskAttachments(s, newTaskIDs, covers, doer)
	if err != nil {
		return err
	}
	if err := copyTaskReferences(s, newTaskIDs); err != nil {
		return err
	}
	if td.WithSubtasks {
		if err := copySubtaskRelations(s, doer, newTaskIDs); err != nil {
			return err
		}
	}

	// An independent copy must not point to the originals' attachments, they may be deleted
	rewriteURLs := func(text string) string {
		if !td.independent() {
			return text
		}
		return rewriteAttachmentURLs(text, newTaskIDs, newAttachmentIDs)
	}
	for _, c := range copies {
		description := rewriteURLs(c.Description)
		if description == c.Description {
			continue
		}
		c.Description = description
		if _, err := s.ID(c.ID).Cols("description").Update(&Task{Description: description}); err != nil {
			return err
		}
	}
	if td.WithComments {
		if err := copyTaskComments(s, newTaskIDs, rewriteURLs); err != nil {
			return err
		}
	}

	// Create "copied from/to" relation
	if !td.independent() {
		rel := &TaskRelation{
			TaskID:       newTask.ID,
			OtherTaskID:  td.TaskID,
			RelationKind: RelationKindCopiedFrom,
		}
		if err := rel.Create(s, doer); err != nil {
			return err
		}
	}

	// Re-read the task to populate all fields for the response
	td.Task = newTask
	return td.Task.ReadOne(s, doer)
}

func (td *TaskDuplicate) newCopy(original *Task, projectID int64, assignees []*user.User) *Task {
	newTask := &Task{
		Title:       original.Title,
		Description: original.Description,
		Done:        false,
		DueDate:     original.DueDate,
		ProjectID:   projectID,
		RepeatAfter: original.RepeatAfter,
		RepeatMode:  original.RepeatMode,
		Priority:    original.Priority,
		StartDate:   original.StartDate,
		EndDate:     original.EndDate,
		HexColor:    original.HexColor,
		PercentDone: original.PercentDone,
		Assignees:   assignees,
		Reminders:   original.Reminders,
	}
	if td.KeepDone {
		newTask.Done = original.Done
		newTask.DoneAt = original.DoneAt
	}
	return newTask
}

// copyTaskComments inserts the comments directly, so nobody gets notified about them.
func copyTaskComments(s *xorm.Session, newTaskIDs map[int64]int64, rewrite func(string) string) error {
	comments := []*TaskComment{}
	if err := s.In("task_id", slices.Collect(maps.Keys(newTaskIDs))).OrderBy("id asc").Find(&comments); err != nil {
		return err
	}
	for _, comment := range comments {
		comment.ID = 0
		comment.TaskID = newTaskIDs[comment.TaskID]
		comment.Comment = rewrite(comment.Comment)
		// Keep the original timestamps
		if _, err := s.NoAutoTime().Insert(comment); err != nil {
			return err
		}
	}
	return nil
}

// lockForDuplicate locks what the copy writes to. The original only needs write access when the copy
// goes into its own project, otherwise read access is enough and only the target is locked for writing.
func (td *TaskDuplicate) lockForDuplicate(s *xorm.Session, doer web.Auth) (views []*ProjectView, err error) {
	original, err := GetTaskSimple(s, &Task{ID: td.TaskID})
	if err != nil {
		return nil, err
	}

	target := td.targetProjectID(&original)
	if target == original.ProjectID {
		_, views, err = lockViewsAndTasksForWrite(s, doer, []int64{td.TaskID}, target)
		return views, err
	}

	views, err = lockProjectViewsForPositionUpdate(s, target)
	if err != nil {
		return nil, err
	}

	locked, err := GetTaskSimple(lockingSession(s), &Task{ID: td.TaskID})
	if err != nil {
		return nil, err
	}
	db.Forget(s, taskMemoKey(td.TaskID))

	canRead, _, err := (&Project{ID: locked.ProjectID}).CanRead(s, doer)
	if err != nil {
		return nil, err
	}
	canWrite, err := (&Project{ID: target}).CanWrite(s, doer)
	if err != nil {
		return nil, err
	}
	if !canRead || !canWrite {
		return nil, ErrGenericForbidden{}
	}
	return views, nil
}

func assigneesWithAccess(s *xorm.Session, assignees []*user.User, projectID int64) (withAccess []*user.User, err error) {
	for _, assignee := range assignees {
		canRead, _, err := (&Project{ID: projectID}).CanRead(s, assignee)
		if err != nil {
			return nil, err
		}
		if canRead {
			withAccess = append(withAccess, assignee)
		}
	}
	return withAccess, nil
}
