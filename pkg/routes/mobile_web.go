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
	"io/fs"
	"net/http"
	"os"
	"path"
	"regexp"
	"strings"

	"code.vikunja.io/api/branding"

	"github.com/labstack/echo/v5"
)

const (
	mobileWebPrefix = "/m/"
	// Set by the phone interface to keep a browser on the classic web.
	mobileWebCookie        = "vikushop_web"
	mobileWebCookieClassic = "classic"
)

// Everything not listed here (login, OIDC callback, link shares, settings, api,
// dav, files) stays on the classic web.
var (
	mobileRedirectTaskPath    = regexp.MustCompile(`^/tasks/([0-9]+)$`)
	mobileRedirectProjectPath = regexp.MustCompile(`^/projects/([0-9]+)(?:/-?[0-9]+)?$`)
)

// mobileWeb serves the phone web interface under /m/ and, with redirect, sends
// phones there. files contains the build in dist/.
func mobileWeb(files fs.FS, redirect bool) echo.MiddlewareFunc {
	assetFs := http.FS(files)

	// Without a web build there is nothing to redirect to.
	_, err := fs.Stat(files, path.Join(rootPath, indexFile))
	redirect = redirect && err == nil

	return func(next echo.HandlerFunc) echo.HandlerFunc {
		return func(c *echo.Context) error {
			p := c.Request().URL.Path
			// Only reads are ours; anything else goes on as before.
			if m := c.Request().Method; m != http.MethodGet && m != http.MethodHead {
				return next(c)
			}

			if p == strings.TrimSuffix(mobileWebPrefix, "/") {
				return c.Redirect(http.StatusFound, mobileWebPrefix)
			}

			if rest, ok := strings.CutPrefix(p, mobileWebPrefix); ok {
				return serveMobileFile(c, assetFs, rest)
			}

			if redirect {
				if target, ok := mobileRedirectTarget(c.Request()); ok {
					c.Response().Header().Set("Cache-Control", "no-store")
					return c.Redirect(http.StatusFound, target)
				}
			}

			return next(c)
		}
	}
}

// serveMobileFile serves a file of the phone interface, falling back to its
// index.html for the routes it handles itself.
func serveMobileFile(c *echo.Context, assetFs http.FileSystem, p string) error {
	index := path.Join(rootPath, indexFile)
	name := path.Join(rootPath, path.Clean("/"+p)) // "/"+ for security

	file, info, err := openMobileFile(assetFs, name)
	if os.IsNotExist(err) || (err == nil && info.IsDir()) {
		if file != nil {
			file.Close()
		}
		name = index
		file, info, err = openMobileFile(assetFs, name)
	}
	if os.IsNotExist(err) {
		return c.String(http.StatusNotFound, "The mobile web interface is not included in this build.")
	}
	if err != nil {
		return err
	}
	defer file.Close()

	// The prefix keeps the cache apart from the classic web's files of the same name.
	etag, err := generateEtag(file, "mobile/"+name)
	if err != nil {
		return err
	}

	if name != index {
		c.Set(staticAssetLogPathKey, mobileWebPrefix+strings.TrimPrefix(name, rootPath))
	}

	// Vite puts a content hash into the names under assets/. serveFile would not
	// cache them: it does not match mime types carrying a charset.
	if strings.HasPrefix(name, path.Join(rootPath, "assets")+"/") {
		h := c.Response().Header()
		h.Set("Server", branding.Name())
		h.Set("Vary", "Accept-Encoding")
		h.Set("Etag", etag)
		h.Set("Cache-Control", cacheControlMax)
		http.ServeContent(c.Response(), c.Request(), info.Name(), info.ModTime(), file)
		return nil
	}
	return serveFile(c, file, info, etag)
}

func openMobileFile(assetFs http.FileSystem, name string) (http.File, os.FileInfo, error) {
	file, err := assetFs.Open(name)
	if err != nil {
		return nil, nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, nil, err
	}
	return file, info, nil
}

// isPhoneUserAgent matches iPhones and Android phones, not iPads or Android tablets.
func isPhoneUserAgent(ua string) bool {
	return strings.Contains(ua, "Mobi")
}

// mobileRedirectTarget returns where to send a phone which opens a page of the
// classic web. The query is dropped on purpose.
func mobileRedirectTarget(r *http.Request) (string, bool) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return "", false
	}
	if r.Header.Get("Sec-Fetch-Mode") != "navigate" && !strings.Contains(r.Header.Get("Accept"), "text/html") {
		return "", false
	}
	if !isPhoneUserAgent(r.UserAgent()) {
		return "", false
	}
	if cookie, err := r.Cookie(mobileWebCookie); err == nil && cookie.Value == mobileWebCookieClassic {
		return "", false
	}

	p := r.URL.Path
	if p == "/" {
		return mobileWebPrefix, true
	}
	if m := mobileRedirectTaskPath.FindStringSubmatch(p); m != nil {
		return mobileWebPrefix + "tasks/" + m[1], true
	}
	if m := mobileRedirectProjectPath.FindStringSubmatch(p); m != nil {
		return mobileWebPrefix + "projects/" + m[1], true
	}
	return "", false
}
