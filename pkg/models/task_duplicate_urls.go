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
	"regexp"
	"strconv"
)

// Matches the path of attachment urls in all api versions and without one.
var attachmentURLPathRegex = regexp.MustCompile(`/tasks/(\d+)/attachments/(\d+)`)

// rewriteAttachmentURLs points attachment urls in the text to the copied attachments.
// Urls are only changed when both their task and their attachment were copied.
func rewriteAttachmentURLs(text string, taskIDs, attachmentIDs map[int64]int64) string {
	return attachmentURLPathRegex.ReplaceAllStringFunc(text, func(match string) string {
		ids := attachmentURLPathRegex.FindStringSubmatch(match)
		// An id which does not fit into an int64 parses to a value which is in no map
		taskID, _ := strconv.ParseInt(ids[1], 10, 64)
		attachmentID, _ := strconv.ParseInt(ids[2], 10, 64)
		newTaskID, taskCopied := taskIDs[taskID]
		newAttachmentID, attachmentCopied := attachmentIDs[attachmentID]
		if !taskCopied || !attachmentCopied {
			return match
		}
		return "/tasks/" + strconv.FormatInt(newTaskID, 10) + "/attachments/" + strconv.FormatInt(newAttachmentID, 10)
	})
}
