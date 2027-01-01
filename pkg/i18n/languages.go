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
	"slices"
	"strings"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/log"
)

// AllowedLanguages returns the language codes of service.languages, which users
// may choose from. The fallback language is always part of it. Returns nil when
// the instance does not restrict languages.
func AllowedLanguages() []string {
	// Not GetStringSlice: viper splits env values at spaces, not at commas.
	var entries []string
	switch v := config.ServiceLanguages.Get().(type) {
	case string:
		entries = strings.Split(v, ",")
	case []string:
		entries = v
	case []interface{}:
		for _, entry := range v {
			if s, ok := entry.(string); ok {
				entries = append(entries, s)
			}
		}
	}

	var languages []string
	for _, entry := range entries {
		entry = strings.TrimSpace(entry)
		if entry != "" && !slices.Contains(languages, entry) {
			languages = append(languages, entry)
		}
	}

	if len(languages) > 0 && !slices.Contains(languages, translator.fallbackLang) {
		languages = append(languages, translator.fallbackLang)
	}
	return languages
}

// EffectiveLanguage returns lang, or the fallback language if the instance does
// not allow lang. An empty lang stays empty.
func EffectiveLanguage(lang string) string {
	allowed := AllowedLanguages()
	if lang == "" || allowed == nil || slices.Contains(allowed, lang) {
		return lang
	}
	return translator.fallbackLang
}

func warnUnknownLanguages() {
	var unknown []string
	for _, lang := range AllowedLanguages() {
		if !availableLanguages[lang] {
			unknown = append(unknown, lang)
		}
	}
	if len(unknown) > 0 {
		log.Warningf("service.languages contains codes the server has no translations for: %s", strings.Join(unknown, ", "))
	}
}
