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
	"context"
	"net/url"
	"testing"

	"code.vikunja.io/api/branding"
	"code.vikunja.io/api/pkg/db"
	"code.vikunja.io/api/pkg/modules/keyvalue"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetNameAndFromEmailBrand(t *testing.T) {
	u := &User{Username: "user1"}

	assert.Contains(t, u.GetNameAndFromEmail(), " via "+branding.Name())
}

func TestEnrollTOTPIssuerBrand(t *testing.T) {
	db.LoadAndAssertFixtures(t)
	s := db.NewSession()
	defer s.Close()

	u, err := GetUserByID(s, 2)
	require.NoError(t, err)
	_ = keyvalue.Del(reauthAttemptsKey(u.ID))

	enrolled, err := EnrollTOTP(context.Background(), s, u, "12345678")
	require.NoError(t, err)
	// The otpauth URL may encode spaces in the query as %20, so compare the decoded value.
	parsed, err := url.Parse(enrolled.URL)
	require.NoError(t, err)
	assert.Equal(t, branding.Name(), parsed.Query().Get("issuer"))
}
