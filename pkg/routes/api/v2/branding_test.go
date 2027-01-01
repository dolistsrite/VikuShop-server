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
	"encoding/json"
	"maps"
	"slices"
	"testing"

	"code.vikunja.io/api/branding"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBrandOpenAPI(t *testing.T) {
	api, err := NewCanonicalAPI()
	require.NoError(t, err)
	before := slices.Sorted(maps.Keys(api.OpenAPI().Components.Schemas.Map()))
	BrandOpenAPI(api.OpenAPI())
	doc, err := json.Marshal(api.OpenAPI())
	require.NoError(t, err)
	assert.Equal(t, string(doc), branding.ReplaceProductName(string(doc)))
	assert.Equal(t, branding.Name()+" API", api.OpenAPI().Info.Title)
	assert.Equal(t, before, slices.Sorted(maps.Keys(api.OpenAPI().Components.Schemas.Map())))
	assert.Contains(t, string(doc), "X-Vikunja-Format")
}

func TestCanonicalOpenAPIStaysUnbranded(t *testing.T) {
	api, err := NewCanonicalAPI()
	require.NoError(t, err)
	assert.Equal(t, "Vikunja API", api.OpenAPI().Info.Title)
}
