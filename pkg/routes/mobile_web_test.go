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
	"testing/fstest"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/log"

	"github.com/labstack/echo/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	testMobileIndex  = "<html>mobile index</html>"
	testMobileScript = "console.log('mobile')"
	iPhoneUA         = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
	androidPhoneUA   = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
	androidTabletUA  = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
	iPadUA           = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
	desktopUA        = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"
)

func testMobileFiles() fstest.MapFS {
	return fstest.MapFS{
		"dist/.gitkeep":      {},
		"dist/index.html":    {Data: []byte(testMobileIndex)},
		"dist/assets/x.js":   {Data: []byte(testMobileScript)},
		"dist/manifest.json": {Data: []byte(`{"name":"VikuShop"}`)},
	}
}

func newMobileWebTestEcho(mw ...echo.MiddlewareFunc) *echo.Echo {
	log.InitLogger()
	e := echo.New()
	e.Use(mw...)
	e.Use(static())
	for _, p := range []string{"/api/v1/info", "/dav/*", "/.well-known/caldav"} {
		e.GET(p, func(c *echo.Context) error { return c.String(http.StatusOK, "route") })
	}
	return e
}

func mobileWebRequest(e *echo.Echo, method, url, ua string, header map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, url, nil)
	req.Header.Set("User-Agent", ua)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
	for k, v := range header {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, req)
	return rec
}

func TestMobileWebSwitch(t *testing.T) {
	log.InitLogger()
	previous := config.ServiceMobileWeb.GetBool()
	previousRedirect := config.ServiceMobileWebRedirect.GetBool()
	t.Cleanup(func() {
		config.ServiceMobileWeb.Set(previous)
		config.ServiceMobileWebRedirect.Set(previousRedirect)
	})

	classic := mobileWebRequest(newMobileWebTestEcho(), http.MethodGet, "/", desktopUA, nil)

	t.Run("off", func(t *testing.T) {
		config.ServiceMobileWeb.Set(false)
		config.ServiceMobileWebRedirect.Set(true)
		e := echo.New()
		setupStaticFrontendFilesHandler(e)

		for _, url := range []string{"/", "/m", "/m/", "/m/projects/1", "/projects/1"} {
			rec := mobileWebRequest(e, http.MethodGet, url, iPhoneUA, nil)
			assert.Equal(t, http.StatusOK, rec.Code, url)
			assert.Empty(t, rec.Header().Get("Location"), url)
			assert.Equal(t, classic.Body.String(), rec.Body.String(), url)
			assert.Equal(t, classic.Header().Get("Cache-Control"), rec.Header().Get("Cache-Control"), url)
		}
	})

	t.Run("on", func(t *testing.T) {
		config.ServiceMobileWeb.Set(true)
		config.ServiceMobileWebRedirect.Set(false)
		e := echo.New()
		setupStaticFrontendFilesHandler(e)

		rec := mobileWebRequest(e, http.MethodGet, "/m", iPhoneUA, nil)
		assert.Equal(t, http.StatusFound, rec.Code)
		assert.Equal(t, "/m/", rec.Header().Get("Location"))
	})
}

func TestMobileWebServesFiles(t *testing.T) {
	e := newMobileWebTestEcho(mobileWeb(testMobileFiles(), false))

	t.Run("index and app routes", func(t *testing.T) {
		for _, url := range []string{"/m/", "/m/index.html", "/m/projects/5", "/m/assets", "/m/auth/openid/x?code=1", "/m/missing.js"} {
			rec := mobileWebRequest(e, http.MethodGet, url, iPhoneUA, nil)
			assert.Equal(t, http.StatusOK, rec.Code, url)
			assert.Equal(t, testMobileIndex, rec.Body.String(), url)
			assert.Equal(t, cacheControlNone, rec.Header().Get("Cache-Control"), url)
		}
	})

	t.Run("asset", func(t *testing.T) {
		rec := mobileWebRequest(e, http.MethodGet, "/m/assets/x.js", iPhoneUA, nil)
		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, testMobileScript, rec.Body.String())
		assert.Equal(t, cacheControlMax, rec.Header().Get("Cache-Control"))
		etag := rec.Header().Get("Etag")
		require.NotEmpty(t, etag)

		cached := mobileWebRequest(e, http.MethodGet, "/m/assets/x.js", iPhoneUA, map[string]string{"If-None-Match": etag})
		assert.Equal(t, http.StatusNotModified, cached.Code)
	})

	// The home screen manifest has this name so that it needs no type of its own.
	t.Run("manifest", func(t *testing.T) {
		rec := mobileWebRequest(e, http.MethodGet, "/m/manifest.json", iPhoneUA, nil)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "application/json", rec.Header().Get("Content-Type"))
	})

	t.Run("traversal stays in dist", func(t *testing.T) {
		files := testMobileFiles()
		files["secret.txt"] = &fstest.MapFile{Data: []byte("secret")}
		e := newMobileWebTestEcho(mobileWeb(files, false))
		for _, url := range []string{"/m/../secret.txt", "/m/%2e%2e/secret.txt", "/m/..%2fsecret.txt", "/m/%252e%252e/secret.txt", "/m/..%5csecret.txt"} {
			rec := mobileWebRequest(e, http.MethodGet, url, iPhoneUA, nil)
			assert.NotContains(t, rec.Body.String(), "secret", url)
		}
		rec := mobileWebRequest(e, http.MethodGet, "/m/../index.html", iPhoneUA, nil)
		assert.Equal(t, testMobileIndex, rec.Body.String())
	})

	t.Run("other methods fall through", func(t *testing.T) {
		classic := newMobileWebTestEcho()
		for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions} {
			for _, url := range []string{"/m", "/m/", "/m/projects/5"} {
				want := mobileWebRequest(classic, method, url, iPhoneUA, nil)
				got := mobileWebRequest(e, method, url, iPhoneUA, nil)
				assert.Equal(t, want.Code, got.Code, method+" "+url)
				assert.Equal(t, want.Body.String(), got.Body.String(), method+" "+url)
				assert.Empty(t, got.Header().Get("Location"), method+" "+url)
			}
		}
		rec := mobileWebRequest(e, http.MethodHead, "/m/", iPhoneUA, nil)
		assert.Equal(t, http.StatusOK, rec.Code)
	})

	t.Run("placeholder build", func(t *testing.T) {
		e := newMobileWebTestEcho(mobileWeb(fstest.MapFS{"dist/.gitkeep": {}}, true))
		for _, url := range []string{"/m/", "/m/projects/5"} {
			rec := mobileWebRequest(e, http.MethodGet, url, iPhoneUA, nil)
			assert.Equal(t, http.StatusNotFound, rec.Code, url)
		}
		for _, url := range []string{"/", "/tasks/12", "/projects/3"} {
			rec := mobileWebRequest(e, http.MethodGet, url, iPhoneUA, nil)
			assert.Equal(t, http.StatusOK, rec.Code, url)
			assert.Empty(t, rec.Header().Get("Location"), url)
		}
	})
}

func TestMobileWebRedirect(t *testing.T) {
	e := newMobileWebTestEcho(mobileWeb(testMobileFiles(), true))

	tests := []struct {
		name   string
		method string
		url    string
		ua     string
		header map[string]string
		want   string
	}{
		{name: "iPhone", url: "/", ua: iPhoneUA, want: "/m/"},
		{name: "Android phone", url: "/", ua: androidPhoneUA, want: "/m/"},
		{name: "HEAD", method: http.MethodHead, url: "/", ua: iPhoneUA, want: "/m/"},
		{name: "navigate without html accept", url: "/", ua: iPhoneUA, header: map[string]string{"Accept": "*/*", "Sec-Fetch-Mode": "navigate"}, want: "/m/"},
		{name: "task", url: "/tasks/12", ua: iPhoneUA, want: "/m/tasks/12"},
		{name: "project", url: "/projects/3", ua: iPhoneUA, want: "/m/projects/3"},
		{name: "project view", url: "/projects/3/7", ua: iPhoneUA, want: "/m/projects/3"},
		{name: "query is dropped", url: "/tasks/12?x=1", ua: iPhoneUA, want: "/m/tasks/12"},
		{name: "other cookie value", url: "/", ua: iPhoneUA, header: map[string]string{"Cookie": "vikushop_web=other"}, want: "/m/"},

		{name: "iPad", url: "/", ua: iPadUA},
		{name: "Android tablet", url: "/", ua: androidTabletUA},
		{name: "desktop", url: "/", ua: desktopUA},
		{name: "classic cookie", url: "/", ua: iPhoneUA, header: map[string]string{"Cookie": "vikushop_web=classic"}},
		{name: "POST", method: http.MethodPost, url: "/", ua: iPhoneUA},
		{name: "json", url: "/", ua: iPhoneUA, header: map[string]string{"Accept": "application/json"}},
		{name: "api", url: "/api/v1/info", ua: iPhoneUA},
		{name: "dav", url: "/dav/principals/", ua: iPhoneUA},
		{name: "well-known", url: "/.well-known/caldav", ua: iPhoneUA},
		{name: "login", url: "/login", ua: iPhoneUA},
		{name: "OIDC callback", url: "/auth/openid/x", ua: iPhoneUA},
		{name: "link share", url: "/share/abc/auth", ua: iPhoneUA},
		{name: "file", url: "/favicon.ico", ua: iPhoneUA},
		{name: "favorites project", url: "/projects/-1/-1", ua: iPhoneUA},
		{name: "project settings", url: "/projects/3/settings/edit", ua: iPhoneUA},
		{name: "new project", url: "/projects/new", ua: iPhoneUA},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			method := tt.method
			if method == "" {
				method = http.MethodGet
			}
			rec := mobileWebRequest(e, method, tt.url, tt.ua, tt.header)

			assert.Equal(t, tt.want, rec.Header().Get("Location"))
			if tt.want != "" {
				assert.Equal(t, http.StatusFound, rec.Code)
				assert.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
			}
		})
	}

	t.Run("redirect off", func(t *testing.T) {
		e := newMobileWebTestEcho(mobileWeb(testMobileFiles(), false))
		rec := mobileWebRequest(e, http.MethodGet, "/", iPhoneUA, nil)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Empty(t, rec.Header().Get("Location"))
	})
}
