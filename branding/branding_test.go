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

package branding

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLoad(t *testing.T) {
	b, err := Load([]byte(`{"name":"VikuShop"}`))
	require.NoError(t, err)
	assert.Equal(t, Brand{Name: "VikuShop", ShortName: "VikuShop"}, b)
	for _, bad := range []string{`{}`, `{"name":""}`, `{"name":"A<B"}`, `{"name":"A:B"}`, `{"name":"A\"B"}`,
		`{"name":"` + strings.Repeat("a", 21) + `"}`, `{"name":"Ok","shortName":"` + strings.Repeat("a", 13) + `"}`, `not json`} {
		_, err := Load([]byte(bad))
		assert.Error(t, err, bad)
	}
}

func TestEmbeddedBrandIsValid(t *testing.T) {
	b, err := Load(brandJSON)
	require.NoError(t, err)
	assert.Equal(t, b.Name, Name())
	assert.Equal(t, b.ShortName, ShortName())
}

func TestReplaceProductName(t *testing.T) {
	n := Name()
	for in, want := range map[string]string{
		"Vikunja is loading…": n + " is loading…", "Open Vikunja": "Open " + n,
		"Vikunja's API": n + "'s API", "Vikunja-Konto": n + "-Konto", "Vikunjassa": n + "ssa",
		"あなたのVikunjaアカウント": "あなたの" + n + "アカウント", "Vikunja의": n + "의",
		"[Vikunja](https://vikunja.io)": "[" + n + "](https://vikunja.io)", "Vikunja Vikunja": n + " " + n,
		"ויקוניה": n, "": "",
		"X-Vikunja-Signature": "X-Vikunja-Signature", "`X-Vikunja-Format: markdown`": "`X-Vikunja-Format: markdown`",
		"VikunjaInfos": "VikunjaInfos", "#/definitions/shared.VikunjaInfos": "#/definitions/shared.VikunjaInfos",
		"MigrationVikunjaFile": "MigrationVikunjaFile", "VIKUNJA_MCP_TOKEN": "VIKUNJA_MCP_TOKEN",
		"https://community.vikunja.io/": "https://community.vikunja.io/",
	} {
		assert.Equal(t, want, ReplaceProductName(in), in)
	}
}

func TestProductToken(t *testing.T) { assert.NotContains(t, ProductToken(), " ") }
