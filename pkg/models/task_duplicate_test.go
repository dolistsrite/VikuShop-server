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
	"io"
	"testing"
	"time"

	"code.vikunja.io/api/pkg/db"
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
