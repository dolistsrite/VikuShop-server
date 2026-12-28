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

	"github.com/stretchr/testify/assert"
)

func TestRewriteAttachmentURLs(t *testing.T) {
	taskIDs := map[int64]int64{5: 50, 6: 60}
	attachments := map[int64]copiedAttachment{9: {ID: 90, OldTaskID: 5}, 10: {ID: 100, OldTaskID: 6}}

	for name, tc := range map[string]struct{ text, expected string }{
		"v2":                 {`https://x/api/v2/tasks/5/attachments/9`, `https://x/api/v2/tasks/50/attachments/90`},
		"v1":                 {`<img src="https://x/api/v1/tasks/5/attachments/9">`, `<img src="https://x/api/v1/tasks/50/attachments/90">`},
		"bare":               {`/tasks/5/attachments/9`, `/tasks/50/attachments/90`},
		"query":              {`/tasks/5/attachments/9?preview_size=md`, `/tasks/50/attachments/90?preview_size=md`},
		"two images":         {`a /tasks/5/attachments/9 b /tasks/6/attachments/10 c`, `a /tasks/50/attachments/90 b /tasks/60/attachments/100 c`},
		"unknown task":       {`/tasks/7/attachments/9`, `/tasks/7/attachments/9`},
		"unknown attachment": {`/tasks/5/attachments/11`, `/tasks/5/attachments/11`},
		"mismatched pair":    {`/tasks/6/attachments/9 /tasks/5/attachments/10`, `/tasks/6/attachments/9 /tasks/5/attachments/10`},
		"longer ids":         {`/tasks/55/attachments/9 /tasks/5/attachments/99`, `/tasks/55/attachments/9 /tasks/5/attachments/99`},
		"plain text":         {`task 5 attachment 9`, `task 5 attachment 9`},
		"empty":              {``, ``},
	} {
		t.Run(name, func(t *testing.T) {
			assert.Equal(t, tc.expected, rewriteAttachmentURLs(tc.text, taskIDs, attachments))
		})
	}
}
