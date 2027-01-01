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

package mail

import (
	netmail "net/mail"
	"testing"

	"code.vikunja.io/api/branding"
	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/version"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/wneessen/go-mail"
)

func TestGetMessageBrand(t *testing.T) {
	// The default config provides the sender address.
	config.InitDefaultConfig()

	m := getMessage(&Opts{Subject: "s"})

	sender := (&netmail.Address{Name: branding.Name(), Address: config.MailerFromEmail.GetString()}).String()
	require.Len(t, m.GetFromString(), 1)
	assert.Equal(t, sender, m.GetFromString()[0])
	require.NotEmpty(t, m.GetGenHeader(mail.HeaderUserAgent))
	assert.Equal(t, branding.Name()+" "+version.Version, m.GetGenHeader(mail.HeaderUserAgent)[0])
}
