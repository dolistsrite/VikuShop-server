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

package branding

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The web builds import brand.json from outside their own folder, so the
// image stages which run them have to copy it there first.
func TestDockerfileCopiesBrandIntoNodeStages(t *testing.T) {
	src, err := os.ReadFile("../Dockerfile")
	require.NoError(t, err)

	stages := map[string]string{}
	var stage string
	for _, line := range strings.Split(string(src), "\n") {
		fields := strings.Fields(line)
		if len(fields) > 1 && fields[0] == "FROM" {
			stage = fields[len(fields)-1]
		}
		stages[stage] += line + "\n"
	}

	for _, name := range []string{"frontendbuilder", "mobilebuilder"} {
		beforeBuild, _, built := strings.Cut(stages[name], "pnpm run build")
		require.True(t, built, "%s does not run the build", name)
		assert.Contains(t, beforeBuild, "\nCOPY branding/brand.json /branding/brand.json\n", name)
	}
}
