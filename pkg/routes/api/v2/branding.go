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

package apiv2

import (
	"code.vikunja.io/api/branding"

	"github.com/danielgtaylor/huma/v2"
)

// BrandOpenAPI puts the fork's product name into the prose of the served API
// document. Names, keys and $refs stay as they are. It is not part of
// RegisterAll because the canonical document, from which clients are generated,
// keeps the upstream name.
func BrandOpenAPI(doc *huma.OpenAPI) {
	b := &openAPIBrander{seen: map[*huma.Schema]bool{}}

	if doc.Info != nil {
		brandText(&doc.Info.Title, &doc.Info.Description)
	}
	for _, tag := range doc.Tags {
		brandText(&tag.Description)
	}
	if doc.Components != nil {
		for _, scheme := range doc.Components.SecuritySchemes {
			brandText(&scheme.Description)
		}
		if doc.Components.Schemas != nil {
			for _, schema := range doc.Components.Schemas.Map() {
				b.schema(schema)
			}
		}
	}
	for _, path := range doc.Paths {
		for _, op := range []*huma.Operation{path.Get, path.Put, path.Post, path.Delete, path.Options, path.Head, path.Patch, path.Trace} {
			if op != nil {
				b.operation(op)
			}
		}
	}
}

type openAPIBrander struct {
	// Schemas can reference themselves.
	seen map[*huma.Schema]bool
}

func brandText(texts ...*string) {
	for _, text := range texts {
		*text = branding.ReplaceProductName(*text)
	}
}

func (b *openAPIBrander) operation(op *huma.Operation) {
	brandText(&op.Summary, &op.Description)
	for _, param := range op.Parameters {
		brandText(&param.Description)
		b.schema(param.Schema)
	}
	if op.RequestBody != nil {
		brandText(&op.RequestBody.Description)
		b.content(op.RequestBody.Content)
	}
	for _, response := range op.Responses {
		brandText(&response.Description)
		b.content(response.Content)
		for _, header := range response.Headers {
			brandText(&header.Description)
			b.schema(header.Schema)
		}
	}
}

func (b *openAPIBrander) content(content map[string]*huma.MediaType) {
	for _, mediaType := range content {
		b.schema(mediaType.Schema)
	}
}

func (b *openAPIBrander) schema(s *huma.Schema) {
	if s == nil || b.seen[s] {
		return
	}
	b.seen[s] = true

	brandText(&s.Title, &s.Description)
	for _, property := range s.Properties {
		b.schema(property)
	}
	for _, list := range [][]*huma.Schema{s.AllOf, s.AnyOf, s.OneOf} {
		for _, sub := range list {
			b.schema(sub)
		}
	}
	b.schema(s.Items)
	b.schema(s.Not)
	if additional, ok := s.AdditionalProperties.(*huma.Schema); ok {
		b.schema(additional)
	}
}
