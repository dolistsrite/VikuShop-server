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
	"testing"

	"code.vikunja.io/api/branding"

	"github.com/stretchr/testify/assert"
)

func TestTranslationsAreBranded(t *testing.T) {
	Init()
	for lang, store := range translator.translations {
		for key, v := range store {
			assert.Equal(t, v, branding.ReplaceProductName(v), "%s %s", lang, key)
		}
	}
	assert.Equal(t, "Open "+branding.Name(), T("en", "notifications.common.actions.open_vikunja"))
	assert.Contains(t, T("de-DE", "notifications.common.actions.open_vikunja"), branding.Name())
	assert.Contains(t, T("en", "feeds.notifications.title", "x"), branding.Name())
	assert.Contains(t, T("en", "notifications.migration.failed.report"), "https://community.vikunja.io/")
}
