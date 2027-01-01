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

package i18n

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/log"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setLanguages(t *testing.T, v any) {
	config.ServiceLanguages.Set(v)
	t.Cleanup(func() { config.ServiceLanguages.Set("") })
}

func TestAllowedLanguages(t *testing.T) {
	for _, tc := range []struct {
		name string
		in   any
		want []string
	}{
		{"empty", "", nil},
		{"only separators", " , ,", nil},
		{"list", "de-DE,en", []string{"de-DE", "en"}},
		{"spaces and empty entries", " de-DE , fr-FR ,,", []string{"de-DE", "fr-FR", "en"}},
		{"duplicates", "de-DE,de-DE", []string{"de-DE", "en"}},
		{"order kept", "en,de-DE", []string{"en", "de-DE"}},
		{"yaml list", []interface{}{"de-DE"}, []string{"de-DE", "en"}},
		{"string slice", []string{" de-DE ", ""}, []string{"de-DE", "en"}},
		{"empty yaml list", []interface{}{}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setLanguages(t, tc.in)
			assert.Equal(t, tc.want, AllowedLanguages())
		})
	}
}

func TestEffectiveLanguage(t *testing.T) {
	assert.Equal(t, "fr-FR", EffectiveLanguage("fr-FR"))

	setLanguages(t, "de-DE")
	assert.Equal(t, "en", EffectiveLanguage("fr-FR"))
	assert.Equal(t, "de-DE", EffectiveLanguage("de-DE"))
	assert.Equal(t, "en", EffectiveLanguage("en"))
	assert.Empty(t, EffectiveLanguage(""))
}

func TestTFallsBackForDisallowedLanguage(t *testing.T) {
	Init()
	setLanguages(t, "de-DE")

	k := "notifications.common.actions.open_task"
	assert.Equal(t, T("en", k), T("fr-FR", k))
	assert.NotEqual(t, T("en", k), T("de-DE", k))

	plural := "notifications.account.deletion.scheduled.subject_days"
	assert.Equal(t, TP("en", plural, 2, "2"), TP("fr-FR", plural, 2, "2"))
	assert.NotEqual(t, TP("en", plural, 2, "2"), TP("de-DE", plural, 2, "2"))
}

func TestInitWarnsAboutUnknownLanguageCodes(t *testing.T) {
	dir := t.TempDir()
	log.ConfigureStandardLogger(true, "file", dir, "WARNING", "text")
	t.Cleanup(log.InitLogger)
	logged := func() string {
		content, err := os.ReadFile(filepath.Join(dir, "standard.log"))
		require.NoError(t, err)
		return string(content)
	}

	setLanguages(t, "de-DE,en")
	Init()
	assert.Empty(t, logged())

	setLanguages(t, "de-DE,xx-XX,german")
	Init()
	assert.Equal(t, 1, strings.Count(logged(), "\n"))
	assert.Contains(t, logged(), "xx-XX, german")
	assert.Equal(t, []string{"de-DE", "xx-XX", "german", "en"}, AllowedLanguages())
}
