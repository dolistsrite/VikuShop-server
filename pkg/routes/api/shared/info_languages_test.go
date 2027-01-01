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

package shared

import (
	"encoding/json"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/log"
	"code.vikunja.io/api/pkg/modules/keyvalue"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildInfoAllowedLanguages(t *testing.T) {
	log.InitLogger()
	config.InitDefaultConfig()
	keyvalue.InitStorage()
	t.Cleanup(func() { config.ServiceLanguages.Set("") })

	info := BuildInfo()
	assert.Equal(t, []string{}, info.AllowedLanguages)
	encoded, err := json.Marshal(info)
	require.NoError(t, err)
	assert.Contains(t, string(encoded), `"allowed_languages":[]`)

	config.ServiceLanguages.Set("de-DE")
	assert.Equal(t, []string{"de-DE", "en"}, BuildInfo().AllowedLanguages)
}
