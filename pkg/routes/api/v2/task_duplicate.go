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

package apiv2

import (
	"context"
	"net/http"

	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/web/handler"

	"github.com/danielgtaylor/huma/v2"
)

// TaskDuplicateOptions is the optional request body of the task duplicate action.
type TaskDuplicateOptions struct {
	TargetProjectID int64 `json:"target_project_id,omitempty" doc:"The project to create the copy in. Omit or set to 0 to copy into the project of the original task. Needs write access to that project."`
	WithSubtasks    bool  `json:"with_subtasks,omitempty" doc:"Also copy all subtasks, recursively, including ones from other projects the user can read. At most 250 tasks can be copied at once."`
	WithComments    bool  `json:"with_comments,omitempty" doc:"Also copy the comments, keeping their author and dates. Nobody is notified about them."`
	KeepDone        bool  `json:"keep_done,omitempty" doc:"Copy the done state and done date of the original. By default the copy is open."`
	LinkOriginal    *bool `json:"link_original,omitempty" doc:"Whether to relate the copy to the original with a \"copied from\" relation. Defaults to true. When false the copy is independent of the original."`
}

// RegisterTaskDuplicateRoutes wires the task-duplicate action onto the Huma API.
//
// TaskDuplicate is a CRUDable Create, so the handler reuses handler.DoCreate
// (its CanCreate enforces read-source + write-target); the only custom part is
// taking TaskID from the path. The body with the options is optional.
func RegisterTaskDuplicateRoutes(api huma.API) {
	tags := []string{"tasks"}

	Register(api, huma.Operation{
		OperationID: "tasks-duplicate",
		Summary:     "Duplicate a task",
		Description: "Copies a task — including its labels, assignees, attachments and reminders — into the same project, and records a \"copied from\" relation back to the original. The optional body changes this: target_project_id copies into another project (assignees without access to it are skipped), with_subtasks also copies all readable subtasks (at most 250 tasks), with_comments copies the comments with their authors and dates, keep_done keeps the done state and link_original=false makes an independent copy: no relation, and attachment urls in descriptions and copied comments point to the copied attachments. The authenticated user needs read access to the source task and write access to the project the copy is created in. Returns the newly created duplicate.",
		Method:      http.MethodPost,
		Path:        "/tasks/{task}/duplicate",
		Tags:        tags,
	}, tasksDuplicate)
}

func init() { AddRouteRegistrar(RegisterTaskDuplicateRoutes) }

func tasksDuplicate(ctx context.Context, in *struct {
	TaskID int64 `path:"task" doc:"The numeric id of the task to duplicate."`
	// A pointer keeps the body optional for clients which send none
	Body *TaskDuplicateOptions
}) (*singleBody[models.TaskDuplicate], error) {
	a, err := authFromCtx(ctx)
	if err != nil {
		return nil, err
	}
	td := &models.TaskDuplicate{TaskID: in.TaskID}
	if o := in.Body; o != nil {
		td.TargetProjectID = o.TargetProjectID
		td.WithSubtasks = o.WithSubtasks
		td.WithComments = o.WithComments
		td.KeepDone = o.KeepDone
		td.LinkOriginal = o.LinkOriginal
	}
	if err := handler.DoCreate(ctx, td, a); err != nil {
		return nil, translateDomainError(err)
	}
	if err := addPositionsToTasks(td.Task); err != nil {
		return nil, translateDomainError(err)
	}
	return &singleBody[models.TaskDuplicate]{Body: td}, nil
}
