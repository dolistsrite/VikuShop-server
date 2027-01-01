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

package routes

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"code.vikunja.io/api/branding"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestServerHeaderBrand(t *testing.T) {
	t.Run("mobile web asset", func(t *testing.T) {
		e := newMobileWebTestEcho(mobileWeb(testMobileFiles(), false))

		rec := mobileWebRequest(e, http.MethodGet, "/m/assets/x.js", iPhoneUA, nil)

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, branding.Name(), rec.Header().Get("Server"))
	})

	t.Run("classic file", func(t *testing.T) {
		e := newStaticTestEcho()
		rec := httptest.NewRecorder()

		e.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/index.html", nil))

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, branding.Name(), rec.Header().Get("Server"))
	})
}
