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

package webtests

import (
	"net/http"
	"testing"

	"code.vikunja.io/api/branding"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDocsAreBranded(t *testing.T) {
	e, err := setupTestEnv()
	require.NoError(t, err)

	for _, path := range []string{"/api/v2/openapi.json", "/api/v2/docs", "/api/v1/docs.json", "/api/v1/docs"} {
		t.Run(path, func(t *testing.T) {
			rec := humaRequest(t, e, http.MethodGet, path, "", "", "")
			require.Equal(t, http.StatusOK, rec.Code)
			body := rec.Body.String()
			assert.Contains(t, body, branding.Name())
			assert.Equal(t, body, branding.ReplaceProductName(body))
		})
	}
}
