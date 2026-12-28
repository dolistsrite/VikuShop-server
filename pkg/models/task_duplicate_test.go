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
	"context"
	"io"
	"net/http"
	"strconv"
	"testing"
	"time"

	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/files"
	"code.vikunja.io/api/pkg/user"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
)

func TestTaskDuplicate(t *testing.T) {
	t.Run("basic duplicate", func(t *testing.T) {
		files.InitTestFileFixtures(t)
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		u := &user.User{ID: 1}

		td := &TaskDuplicate{
			TaskID: 1,
		}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		assert.True(t, can)
		err = td.Create(s, u)
		require.NoError(t, err)
		assert.NotEqual(t, int64(0), td.Task.ID)
		assert.NotEqual(t, int64(1), td.Task.ID)
		assert.Equal(t, "task #1", td.Task.Title)

		// Verify labels were copied
		labelCount, err := s.Where("task_id = ?", td.Task.ID).Count(&LabelTask{})
		require.NoError(t, err)
		originalLabelCount, err := s.Where("task_id = ?", int64(1)).Count(&LabelTask{})
		require.NoError(t, err)
		assert.Equal(t, originalLabelCount, labelCount)

		// Verify assignees were copied
		assigneeCount, err := s.Where("task_id = ?", td.Task.ID).Count(&TaskAssginee{})
		require.NoError(t, err)
		originalAssigneeCount, err := s.Where("task_id = ?", int64(1)).Count(&TaskAssginee{})
		require.NoError(t, err)
		assert.Equal(t, originalAssigneeCount, assigneeCount)

		// Verify a "copiedfrom" relation was created
		relationCount, err := s.
			Where("task_id = ? AND other_task_id = ? AND relation_kind = ?",
				td.Task.ID, int64(1), RelationKindCopiedFrom).
			Count(&TaskRelation{})
		require.NoError(t, err)
		assert.Equal(t, int64(1), relationCount)
	})

	t.Run("attachment content is shared", func(t *testing.T) {
		files.InitTestFileFixtures(t)
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		u := &user.User{ID: 1}
		_, err := s.ID(1).Cols("cover_image_attachment_id").Update(&Task{CoverImageAttachmentID: 1})
		require.NoError(t, err)
		td := &TaskDuplicate{TaskID: 1}
		require.NoError(t, td.Create(s, u))

		attachments := []*TaskAttachment{}
		require.NoError(t, s.Where("task_id = ?", td.Task.ID).Find(&attachments))
		require.Len(t, attachments, 2)
		assert.Contains(t, []int64{attachments[0].ID, attachments[1].ID}, td.Task.CoverImageAttachmentID)
		assert.NotEqual(t, int64(1), td.Task.CoverImageAttachmentID)
		for _, attachment := range attachments {
			assert.Equal(t, int64(1), attachment.FileID)
			file := &files.File{ID: attachment.FileID}
			require.NoError(t, file.LoadFileMetaByID(s))
			require.NoError(t, file.LoadFileByID())
			content, err := io.ReadAll(file.File)
			require.NoError(t, err)
			require.NoError(t, file.File.Close())
			assert.Equal(t, "testfile1", string(content))
		}
	})

	t.Run("no permission", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		// User 2 does not have write access to task 1's project (project 1)
		u := &user.User{ID: 2}

		td := &TaskDuplicate{
			TaskID: 1,
		}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		assert.False(t, can)
	})

	t.Run("archived project", func(t *testing.T) {
		db.LoadAndAssertFixtures(t)
		s := db.NewSession()
		defer s.Close()

		// Task 35 lives in project 21 which is archived through its parent project 22
		td := &TaskDuplicate{
			TaskID: 35,
		}
		_, err := td.CanCreate(s, &user.User{ID: 1})
		assert.True(t, IsErrProjectIsArchived(err))
	})

	t.Run("into other project", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 10}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, td.Create(s, u))
		assert.Equal(t, int64(10), td.Task.ProjectID)

		// Only the views of the target may hold the copy, with its default bucket
		buckets := []*TaskBucket{}
		require.NoError(t, s.Where("task_id = ?", td.Task.ID).Find(&buckets))
		require.Len(t, buckets, 1)
		assert.Equal(t, int64(40), buckets[0].ProjectViewID)
		assert.Equal(t, int64(10), buckets[0].BucketID)
		assertPositionsOnlyInProject(t, s, td.Task.ID, 10)
	})

	t.Run("read access on the original suffices for another target", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		// Task 32 is in project 3 which user 1 can only read
		td := &TaskDuplicate{TaskID: 32, TargetProjectID: 1}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		require.True(t, can)
		require.NoError(t, td.Create(s, u))
		assert.Equal(t, int64(1), td.Task.ProjectID)
		assertPositionsOnlyInProject(t, s, td.Task.ID, 1)
	})

	t.Run("no read on the original with a writable target", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 41, TargetProjectID: 1}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		assert.False(t, can)
		require.ErrorIs(t, td.Create(s, u), ErrGenericForbidden{})
	})

	t.Run("target without write access", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 9}
		can, err := td.CanCreate(s, u)
		require.NoError(t, err)
		assert.False(t, can)
		require.ErrorIs(t, td.Create(s, u), ErrGenericForbidden{})
	})

	t.Run("target does not exist", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 99999}
		_, err := td.CanCreate(s, u)
		assert.True(t, IsErrProjectDoesNotExist(err), "got %v", err)
	})

	t.Run("target archived", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 22}
		_, err := td.CanCreate(s, u)
		assert.True(t, IsErrProjectIsArchived(err), "got %v", err)
	})

	t.Run("assignee without access to target is skipped", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		// Task 30 is assigned to users 1 and 2, user 2 cannot see project 10
		td := &TaskDuplicate{TaskID: 30, TargetProjectID: 10}
		require.NoError(t, td.Create(s, u))

		assignees := []*TaskAssginee{}
		require.NoError(t, s.Where("task_id = ?", td.Task.ID).Find(&assignees))
		require.Len(t, assignees, 1)
		assert.Equal(t, int64(1), assignees[0].UserID)
	})

	t.Run("link_original false", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		linkOriginal := false
		td := &TaskDuplicate{TaskID: 1, LinkOriginal: &linkOriginal}
		require.NoError(t, td.Create(s, u))

		count, err := s.Where("task_id = ? OR other_task_id = ?", td.Task.ID, td.Task.ID).Count(&TaskRelation{})
		require.NoError(t, err)
		assert.Equal(t, int64(0), count)
	})

	t.Run("keep_done", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		doneAt := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
		_, err := s.ID(2).Cols("done_at").Update(&Task{DoneAt: doneAt})
		require.NoError(t, err)

		// Project 10 has no done bucket in the fixtures
		done := &Bucket{Title: "Done", ProjectViewID: 40, CreatedByID: 1, Position: 100}
		_, err = s.Insert(done)
		require.NoError(t, err)
		_, err = s.ID(40).Cols("done_bucket_id").Update(&ProjectView{DoneBucketID: done.ID})
		require.NoError(t, err)

		td := &TaskDuplicate{TaskID: 2, TargetProjectID: 10, KeepDone: true}
		require.NoError(t, td.Create(s, u))
		assert.True(t, td.Task.Done)
		assert.Equal(t, doneAt.Unix(), td.Task.DoneAt.Unix())

		buckets := []*TaskBucket{}
		require.NoError(t, s.Where("task_id = ?", td.Task.ID).Find(&buckets))
		require.Len(t, buckets, 1)
		assert.Equal(t, done.ID, buckets[0].BucketID)
	})

	t.Run("without keep_done the copy is open", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 2}
		require.NoError(t, td.Create(s, u))
		assert.False(t, td.Task.Done)
		assert.True(t, td.Task.DoneAt.IsZero())
	})

	t.Run("with_subtasks copies tree", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addSubtask(t, s, 1, 33)

		relationsBefore := taskRelationsOf(t, s, 1, 29, 33)

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 10, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))

		subtasks := subtaskIDs(t, s, td.Task.ID)
		require.Len(t, subtasks, 2)
		for i, originalID := range []int64{29, 33} {
			original, err := GetTaskByIDSimple(s, originalID)
			require.NoError(t, err)
			copied, err := GetTaskByIDSimple(s, subtasks[i])
			require.NoError(t, err)
			assert.Equal(t, original.Title, copied.Title)
			assert.Equal(t, int64(10), copied.ProjectID)
			assertPositionsOnlyInProject(t, s, copied.ID, 10)

			// Only the mirrored parent relation, nothing else
			relations := taskRelationsOf(t, s, copied.ID)
			require.Len(t, relations, 1)
			assert.Equal(t, RelationKindParenttask, relations[0].RelationKind)
			assert.Equal(t, td.Task.ID, relations[0].OtherTaskID)
		}
		// Two subtask relations plus "copied from"; task 1's "related" relations are dropped
		assert.Len(t, taskRelationsOf(t, s, td.Task.ID), 3)

		// The original tree only gained the inverse of "copied from"
		assert.Len(t, taskRelationsOf(t, s, 1, 29, 33), len(relationsBefore)+1)
		assert.Len(t, subtaskIDs(t, s, 1), 2)
	})

	t.Run("subtasks keep their labels, attachments and allowed assignees", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		_, err := s.Insert(&LabelTask{TaskID: 29, LabelID: 1})
		require.NoError(t, err)
		attachment := &TaskAttachment{TaskID: 29, FileID: 1, CreatedByID: 1}
		_, err = s.Insert(attachment)
		require.NoError(t, err)
		_, err = s.ID(29).Cols("cover_image_attachment_id").Update(&Task{CoverImageAttachmentID: attachment.ID})
		require.NoError(t, err)
		_, err = s.Insert(&TaskAssginee{TaskID: 29, UserID: 2})
		require.NoError(t, err)

		td := &TaskDuplicate{TaskID: 1, TargetProjectID: 10, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))
		subtasks := subtaskIDs(t, s, td.Task.ID)
		require.Len(t, subtasks, 1)

		labels, err := s.Where("task_id = ? AND label_id = ?", subtasks[0], 1).Count(&LabelTask{})
		require.NoError(t, err)
		assert.Equal(t, int64(1), labels)
		copied := &TaskAttachment{}
		has, err := s.Where("task_id = ?", subtasks[0]).Get(copied)
		require.NoError(t, err)
		require.True(t, has)
		task, err := GetTaskByIDSimple(s, subtasks[0])
		require.NoError(t, err)
		assert.Equal(t, copied.ID, task.CoverImageAttachmentID)
		assignees, err := s.Where("task_id = ?", subtasks[0]).Count(&TaskAssginee{})
		require.NoError(t, err)
		assert.Equal(t, int64(0), assignees)
	})

	t.Run("without with_subtasks no subtasks", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1}
		require.NoError(t, td.Create(s, u))
		assert.Empty(t, subtaskIDs(t, s, td.Task.ID))
	})

	t.Run("keep_done with subtasks", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addSubtask(t, s, 1, 2)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true, KeepDone: true}
		require.NoError(t, td.Create(s, u))
		assert.False(t, td.Task.Done)

		subtasks := subtaskIDs(t, s, td.Task.ID)
		require.Len(t, subtasks, 2)
		open, err := GetTaskByIDSimple(s, subtasks[0])
		require.NoError(t, err)
		assert.False(t, open.Done)
		done, err := GetTaskByIDSimple(s, subtasks[1])
		require.NoError(t, err)
		assert.True(t, done.Done)
	})

	t.Run("unreadable subtask skipped", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		// Task 41 is in project 36 of user 15
		addSubtask(t, s, 1, 41)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))

		subtasks := subtaskIDs(t, s, td.Task.ID)
		require.Len(t, subtasks, 1)
		copied, err := GetTaskByIDSimple(s, subtasks[0])
		require.NoError(t, err)
		original, err := GetTaskByIDSimple(s, 29)
		require.NoError(t, err)
		assert.Equal(t, original.Title, copied.Title)
		require.Len(t, td.Task.RelatedTasks[RelationKindSubtask], 1)
	})

	t.Run("subtask from other project lands in target", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addSubtask(t, s, 1, 32)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))

		subtasks := subtaskIDs(t, s, td.Task.ID)
		require.Len(t, subtasks, 2)
		for _, id := range subtasks {
			copied, err := GetTaskByIDSimple(s, id)
			require.NoError(t, err)
			assert.Equal(t, int64(1), copied.ProjectID)
			assertPositionsOnlyInProject(t, s, id, 1)
		}
	})

	t.Run("cycle in relations", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addSubtask(t, s, 29, 1)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))
		require.Len(t, subtaskIDs(t, s, td.Task.ID), 1)
	})

	t.Run("250 tasks", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addNewSubtasks(t, s, 1, MaxTasksPerBulkUpdate-2)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		require.NoError(t, td.Create(s, u))
		assert.Len(t, subtaskIDs(t, s, td.Task.ID), MaxTasksPerBulkUpdate-1)
	})

	t.Run("over 250 tasks", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		addNewSubtasks(t, s, 1, MaxTasksPerBulkUpdate-1)

		before, err := s.Count(&Task{})
		require.NoError(t, err)

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		err = td.Create(s, u)
		require.ErrorIs(t, err, ErrTaskDuplicateTooManyTasks{Max: MaxTasksPerBulkUpdate})
		assert.Equal(t, http.StatusBadRequest, ErrTaskDuplicateTooManyTasks{}.HTTPError().HTTPCode)

		after, err := s.Count(&Task{})
		require.NoError(t, err)
		assert.Equal(t, before, after)
	})

	t.Run("rollback", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		// A broken reminder on the subtask fails the copy after the tasks were inserted
		_, err := s.Insert(&TaskReminder{TaskID: 29, Reminder: time.Now(), RelativePeriod: -60})
		require.NoError(t, err)

		before, err := s.Count(&Task{})
		require.NoError(t, err)
		require.NoError(t, s.Commit())
		require.NoError(t, s.Begin())

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true}
		err = td.Create(s, u)
		require.Error(t, err)
		assert.True(t, IsErrReminderRelativeToMissing(err), "got %v", err)
		inserted, err := s.Count(&Task{})
		require.NoError(t, err)
		require.Greater(t, inserted, before)
		require.NoError(t, s.Rollback())

		s2 := db.NewSession()
		defer s2.Close()
		after, err := s2.Count(&Task{})
		require.NoError(t, err)
		assert.Equal(t, before, after)
	})

	t.Run("with_comments keeps author and dates", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		created := time.Date(2019, 3, 4, 5, 6, 7, 0, time.UTC)
		updated := time.Date(2019, 4, 5, 6, 7, 8, 0, time.UTC)
		_, err := s.NoAutoTime().Insert(&TaskComment{TaskID: 29, AuthorID: 5, Comment: "on the subtask", Created: created, Updated: updated})
		require.NoError(t, err)
		events.ClearDispatchedEvents()

		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true, WithComments: true}
		require.NoError(t, td.Create(s, u))

		assertCommentsCopied(t, s, 1, td.Task.ID)
		assertCommentsCopied(t, s, 29, subtaskIDs(t, s, td.Task.ID)[0])

		require.NoError(t, s.Commit())
		events.DispatchPending(context.Background(), s)
		assert.Equal(t, 0, events.CountDispatchedEvents((&TaskCommentCreatedEvent{}).Name()))
	})

	t.Run("without with_comments no comments", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()

		td := &TaskDuplicate{TaskID: 1}
		require.NoError(t, td.Create(s, u))
		count, err := s.Where("task_id = ?", td.Task.ID).Count(&TaskComment{})
		require.NoError(t, err)
		assert.Equal(t, int64(0), count)
	})

	t.Run("independent copy rewrites description and comment urls", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		// The subtask embeds its own image and one of the parent
		_, err := s.In("id", 2, 3).Delete(&TaskAttachment{})
		require.NoError(t, err)
		subAttachment := &TaskAttachment{TaskID: 29, FileID: 1, CreatedByID: 1}
		_, err = s.Insert(subAttachment)
		require.NoError(t, err)
		text := `<img src="http://x/api/v1/tasks/1/attachments/1"> <img src="http://x/api/v2/tasks/29/attachments/` +
			strconv.FormatInt(subAttachment.ID, 10) + `"> http://x/tasks/34/attachments/4`
		_, err = s.ID(29).Cols("description").Update(&Task{Description: text})
		require.NoError(t, err)
		_, err = s.Insert(&TaskComment{TaskID: 1, AuthorID: 1, Comment: text})
		require.NoError(t, err)

		linkOriginal := false
		td := &TaskDuplicate{TaskID: 1, WithSubtasks: true, WithComments: true, LinkOriginal: &linkOriginal}
		require.NoError(t, td.Create(s, u))
		subID := subtaskIDs(t, s, td.Task.ID)[0]

		parentCopy := &TaskAttachment{}
		has, err := s.Where("task_id = ?", td.Task.ID).Get(parentCopy)
		require.NoError(t, err)
		require.True(t, has)
		subCopy := &TaskAttachment{}
		has, err = s.Where("task_id = ?", subID).Get(subCopy)
		require.NoError(t, err)
		require.True(t, has)

		expected := `<img src="http://x/api/v1/tasks/` + strconv.FormatInt(td.Task.ID, 10) + `/attachments/` + strconv.FormatInt(parentCopy.ID, 10) +
			`"> <img src="http://x/api/v2/tasks/` + strconv.FormatInt(subID, 10) + `/attachments/` + strconv.FormatInt(subCopy.ID, 10) +
			`"> http://x/tasks/34/attachments/4`
		sub, err := GetTaskByIDSimple(s, subID)
		require.NoError(t, err)
		assert.Equal(t, expected, sub.Description)

		count, err := s.Where("task_id = ? AND comment = ?", td.Task.ID, expected).Count(&TaskComment{})
		require.NoError(t, err)
		assert.Equal(t, int64(1), count)
		count, err = s.Where("task_id = ? AND comment = ?", 1, text).Count(&TaskComment{})
		require.NoError(t, err)
		assert.Equal(t, int64(1), count, "the original comment must stay untouched")
	})

	t.Run("upstream mode leaves urls", func(t *testing.T) {
		s, u := loadDuplicateFixtures(t)
		defer s.Close()
		text := `<img src="http://x/api/v1/tasks/1/attachments/1">`
		_, err := s.ID(1).Cols("description").Update(&Task{Description: text})
		require.NoError(t, err)

		td := &TaskDuplicate{TaskID: 1, WithComments: true}
		require.NoError(t, td.Create(s, u))
		assert.Equal(t, text, td.Task.Description)
	})
}

func assertCommentsCopied(t *testing.T, s *xorm.Session, originalID, copyID int64) {
	originals := []*TaskComment{}
	require.NoError(t, s.Where("task_id = ?", originalID).OrderBy("id asc").Find(&originals))
	require.NotEmpty(t, originals)
	copies := []*TaskComment{}
	require.NoError(t, s.Where("task_id = ?", copyID).OrderBy("id asc").Find(&copies))
	require.Len(t, copies, len(originals))
	for i, original := range originals {
		assert.NotEqual(t, original.ID, copies[i].ID)
		assert.Equal(t, original.Comment, copies[i].Comment)
		assert.Equal(t, original.AuthorID, copies[i].AuthorID)
		assert.Equal(t, original.Created.Unix(), copies[i].Created.Unix())
		assert.Equal(t, original.Updated.Unix(), copies[i].Updated.Unix())
	}
}

func addSubtask(t *testing.T, s *xorm.Session, parentID, childID int64) {
	_, err := s.Insert(&[]*TaskRelation{
		{TaskID: parentID, OtherTaskID: childID, RelationKind: RelationKindSubtask, CreatedByID: 1},
		{TaskID: childID, OtherTaskID: parentID, RelationKind: RelationKindParenttask, CreatedByID: 1},
	})
	require.NoError(t, err)
}

func addNewSubtasks(t *testing.T, s *xorm.Session, parentID int64, count int) {
	for i := range count {
		task := &Task{Title: "child", ProjectID: 1, Index: int64(1000 + i), CreatedByID: 1, UID: "child-" + strconv.Itoa(i)}
		_, err := s.Insert(task)
		require.NoError(t, err)
		addSubtask(t, s, parentID, task.ID)
	}
}

func taskRelationsOf(t *testing.T, s *xorm.Session, taskIDs ...int64) (relations []*TaskRelation) {
	require.NoError(t, s.In("task_id", taskIDs).OrderBy("id asc").Find(&relations))
	return relations
}

func subtaskIDs(t *testing.T, s *xorm.Session, taskID int64) (ids []int64) {
	for _, relation := range taskRelationsOf(t, s, taskID) {
		if relation.RelationKind == RelationKindSubtask {
			ids = append(ids, relation.OtherTaskID)
		}
	}
	return ids
}

func loadDuplicateFixtures(t *testing.T) (*xorm.Session, *user.User) {
	files.InitTestFileFixtures(t)
	db.LoadAndAssertFixtures(t)
	return db.NewSession(), &user.User{ID: 1}
}

func assertPositionsOnlyInProject(t *testing.T, s *xorm.Session, taskID, projectID int64) {
	positions := []*TaskPosition{}
	require.NoError(t, s.Where("task_id = ?", taskID).Find(&positions))
	require.NotEmpty(t, positions)
	for _, position := range positions {
		view, err := GetProjectViewByID(s, position.ProjectViewID)
		require.NoError(t, err)
		assert.Equal(t, projectID, view.ProjectID)
	}
}
