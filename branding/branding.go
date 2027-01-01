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

// Package branding holds the product name. brand.json is its only source, the
// web builds import the same file.
package branding

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

//go:embed brand.json
var brandJSON []byte

// Brand is the content of brand.json.
type Brand struct {
	Name      string `json:"name"`
	ShortName string `json:"shortName"`
}

const (
	upstreamName       = "Vikunja"
	upstreamNameHebrew = "ויקוניה"
	maxShortNameLength = 12
)

// The name ends up in HTTP headers, mail senders and the TOTP issuer, so only
// harmless ASCII characters are allowed.
var namePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 .-]{0,19}$`)

var (
	errInvalidName      = errors.New("invalid brand name")
	errInvalidShortName = errors.New("invalid brand short name")
)

var embedded = mustLoad(brandJSON)

// Load parses and validates a brand file. An empty short name defaults to the
// name, which only works for names short enough to be a short name.
func Load(data []byte) (Brand, error) {
	var b Brand
	if err := json.Unmarshal(data, &b); err != nil {
		return Brand{}, fmt.Errorf("invalid brand file: %w", err)
	}
	if !namePattern.MatchString(b.Name) {
		return Brand{}, fmt.Errorf("%w %q: must match %s", errInvalidName, b.Name, namePattern)
	}
	if b.ShortName == "" {
		if len(b.Name) > maxShortNameLength {
			return Brand{}, fmt.Errorf("%w: name %q has more than %d characters, set an explicit shortName", errInvalidShortName, b.Name, maxShortNameLength)
		}
		b.ShortName = b.Name
		return b, nil
	}
	if !namePattern.MatchString(b.ShortName) || len(b.ShortName) > maxShortNameLength {
		return Brand{}, fmt.Errorf("%w %q: must match %s and have at most %d characters", errInvalidShortName, b.ShortName, namePattern, maxShortNameLength)
	}
	return b, nil
}

func mustLoad(data []byte) Brand {
	b, err := Load(data)
	if err != nil {
		panic(err)
	}
	return b
}

// Name returns the product name.
func Name() string {
	return embedded.Name
}

// ShortName returns the short product name.
func ShortName() string {
	return embedded.ShortName
}

// ProductToken returns the name without spaces, for use in user agents.
func ProductToken() string {
	return strings.ReplaceAll(Name(), " ", "")
}

// ReplaceProductName replaces the upstream product name in a text with ours.
// Technical identifiers like X-Vikunja-Signature, VikunjaInfos or VIKUNJA_ and
// lowercase occurrences like vikunja.io stay untouched.
func ReplaceProductName(s string) string {
	var out strings.Builder
	rest := 0
	for from := 0; ; {
		i := strings.Index(s[from:], upstreamName)
		if i < 0 {
			break
		}
		start := from + i
		end := start + len(upstreamName)
		from = end
		if isPartOfIdentifier(s, start, end) {
			continue
		}
		out.WriteString(s[rest:start])
		out.WriteString(Name())
		rest = end
	}
	out.WriteString(s[rest:])
	return strings.ReplaceAll(out.String(), upstreamNameHebrew, Name())
}

// isPartOfIdentifier checks whether s[start:end] belongs to a longer technical
// name. Only ASCII neighbours count, translations glue words of other scripts
// directly to the name.
func isPartOfIdentifier(s string, start, end int) bool {
	if start > 0 {
		before := s[start-1]
		if isASCIIUpper(before) || isASCIILower(before) || isASCIIDigit(before) || before == '_' {
			return true
		}
	}
	if strings.HasSuffix(s[:start], "X-") {
		return true
	}
	if end < len(s) {
		after := s[end]
		return isASCIIUpper(after) || isASCIIDigit(after) || after == '_'
	}
	return false
}

func isASCIIUpper(c byte) bool {
	return c >= 'A' && c <= 'Z'
}

func isASCIILower(c byte) bool {
	return c >= 'a' && c <= 'z'
}

func isASCIIDigit(c byte) bool {
	return c >= '0' && c <= '9'
}
