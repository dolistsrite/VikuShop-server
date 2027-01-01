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

package models

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"code.vikunja.io/api/branding"
	"code.vikunja.io/api/pkg/version"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSendWebhookPayloadHeaders(t *testing.T) {
	var got http.Header
	srv := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		got = r.Header.Clone()
	}))
	defer srv.Close()

	previous := webhookClient
	webhookClient = srv.Client()
	t.Cleanup(func() { webhookClient = previous })

	err := (&Webhook{TargetURL: srv.URL, Secret: "s"}).sendWebhookPayload(&WebhookPayload{})
	require.NoError(t, err)

	assert.Equal(t, branding.ProductToken()+"/"+version.Version, got.Get("User-Agent"))
	// The signature header is part of the webhook protocol and keeps its name.
	assert.NotEmpty(t, got.Get("X-Vikunja-Signature"))
}
