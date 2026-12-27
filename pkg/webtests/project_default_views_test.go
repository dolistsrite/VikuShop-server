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
	"encoding/json"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/models"
	"code.vikunja.io/api/pkg/web/handler"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Projects created through both APIs follow service.defaultprojectviews.
func TestProjectDefaultViews(t *testing.T) {
	previous := config.ServiceDefaultProjectViews.Get()
	config.ServiceDefaultProjectViews.Set("list")
	t.Cleanup(func() { config.ServiceDefaultProjectViews.Set(previous) })

	assertListOnly := func(t *testing.T, body []byte) {
		t.Helper()
		created := &models.Project{}
		require.NoError(t, json.Unmarshal(body, created))
		require.Len(t, created.Views, 1)
		assert.Equal(t, models.ProjectViewKindList, created.Views[0].ViewKind)
	}

	t.Run("v1", func(t *testing.T) {
		testHandler := webHandlerTest{user: &testuser1, strFunc: func() handler.CObject { return &models.Project{} }, t: t}
		rec, err := testHandler.testCreateWithUser(nil, nil, `{"title":"Lorem"}`)
		require.NoError(t, err)
		assertListOnly(t, rec.Body.Bytes())
	})
	t.Run("v2", func(t *testing.T) {
		testHandler := &webHandlerTestV2{user: &testuser1, basePath: "/api/v2/projects", idParam: "project", t: t}
		rec, err := testHandler.testCreateWithUser(nil, nil, `{"title":"Lorem"}`)
		require.NoError(t, err)
		assertListOnly(t, rec.Body.Bytes())
	})
}
