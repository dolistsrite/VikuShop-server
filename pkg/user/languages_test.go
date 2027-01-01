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

package user

import (
	"testing"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/db"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"xorm.io/xorm"
)

func storedLanguage(t *testing.T, s *xorm.Session, id int64) string {
	u, err := GetUserByID(s, id)
	require.NoError(t, err)
	return u.Language
}

var languageCases = []struct {
	name    string
	allowed string
	in      string
	want    string
}{
	{"disallowed becomes en", "de-DE", "fr-FR", "en"},
	{"allowed is kept", "de-DE", "de-DE", "de-DE"},
	{"unrestricted", "", "fr-FR", "fr-FR"},
}

func TestUpdateUserNormalizesLanguage(t *testing.T) {
	for _, tc := range languageCases {
		t.Run(tc.name, func(t *testing.T) {
			db.LoadAndAssertFixtures(t)
			s := db.NewSession()
			defer s.Close()
			config.ServiceLanguages.Set(tc.allowed)
			defer config.ServiceLanguages.Set("")

			_, err := UpdateUser(s, &User{ID: 1, Language: tc.in}, false)
			require.NoError(t, err)
			assert.Equal(t, tc.want, storedLanguage(t, s, 1))
		})
	}
}

func TestCreateUserNormalizesLanguage(t *testing.T) {
	for _, tc := range languageCases {
		t.Run(tc.name, func(t *testing.T) {
			db.LoadAndAssertFixtures(t)
			s := db.NewSession()
			defer s.Close()
			config.ServiceLanguages.Set(tc.allowed)
			defer config.ServiceLanguages.Set("")

			created, err := CreateUser(s, &User{
				Username: "languageuser",
				Email:    config.MailerFromEmail.GetString(),
				Password: "testpassword",
				Language: tc.in,
			})
			require.NoError(t, err)
			assert.Equal(t, tc.want, storedLanguage(t, s, created.ID))

			owner, err := GetUserByID(s, 1)
			require.NoError(t, err)
			bot, err := CreateBotUser(s, &User{Username: "bot-language", Language: tc.in}, owner)
			require.NoError(t, err)
			assert.Equal(t, tc.want, storedLanguage(t, s, bot.ID))
		})
	}
}
