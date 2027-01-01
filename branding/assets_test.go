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
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"image"
	_ "image/jpeg" // registers the decoder
	_ "image/png"  // registers the decoder
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Width and height of every generated raster image, as upstream has them.
var brandRasterSizes = map[string]image.Point{
	"frontend/src/assets/llama-nightscape.jpg":                    {1920, 1920},
	"frontend/src/assets/no-auth-image.jpg":                       {900, 1184},
	"frontend/src/views/migrate/icons/vikunja-file.png":           {256, 256},
	"frontend/public/favicon.ico":                                 {256, 256},
	"frontend/public/images/icons/android-chrome-192x192.png":     {192, 192},
	"frontend/public/images/icons/android-chrome-512x512.png":     {512, 512},
	"frontend/public/images/icons/apple-touch-icon-120x120.png":   {120, 120},
	"frontend/public/images/icons/apple-touch-icon-152x152.png":   {152, 152},
	"frontend/public/images/icons/apple-touch-icon-180x180.png":   {180, 180},
	"frontend/public/images/icons/apple-touch-icon-60x60.png":     {60, 60},
	"frontend/public/images/icons/apple-touch-icon-76x76.png":     {76, 76},
	"frontend/public/images/icons/apple-touch-icon.png":           {180, 180},
	"frontend/public/images/icons/badge-monochrome.png":           {128, 128},
	"frontend/public/images/icons/favicon-16x16.png":              {16, 16},
	"frontend/public/images/icons/favicon-32x32.png":              {32, 32},
	"frontend/public/images/icons/favicon-tracking-32x32.png":     {32, 32},
	"frontend/public/images/icons/icon-maskable.png":              {1024, 1024},
	"frontend/public/images/icons/msapplication-icon-144x144.png": {144, 144},
	"frontend/public/images/icons/mstile-150x150.png":             {270, 270},
	"pkg/notifications/logo.png":                                  {250, 75},
	"mobile/public/apple-touch-icon.png":                          {180, 180},
	"mobile/public/icon-192.png":                                  {192, 192},
	"mobile/public/icon-512.png":                                  {512, 512},
	"mobile/public/icon-maskable-512.png":                         {512, 512},
}

// The size attributes every generated SVG keeps from upstream.
var brandSVGSizes = map[string]string{
	"frontend/src/assets/logo-full.svg":                  `viewBox="0 0 872.6 256.8" width="872.6" height="256.8"`,
	"frontend/src/assets/logo.svg":                       `viewBox="0 0 256 256" width="256" height="256"`,
	"frontend/src/assets/llama.svg":                      `width="145.4" height="204.5"`,
	"frontend/src/assets/llama-cool.svg":                 `width="300" height="312.6"`,
	"frontend/public/images/icons/safari-pinned-tab.svg": `viewBox="0 0 16 16"`,
}

// SHA-256 of the upstream graphics as they were in vikushop-2.9.1.
var upstreamGraphics = map[string]string{
	"frontend/src/assets/logo-full.svg":                           "9365b4035f2af697507c12cc7baba457ec69cf3c62fbb62c5e60781cff4285f6",
	"frontend/src/assets/logo.svg":                                "e9fb68e85ab8b5719594f24b94711c96d9c2345393219a6d857e81fa44e56b76",
	"frontend/src/assets/llama.svg":                               "a765d93d0c2e4a45945e8b0742181c426ef386224db9645dc52c2a3d83c77de3",
	"frontend/src/assets/llama-cool.svg":                          "d6ba3d8a45bf02979daa80fba5ebe82e23f6bcf16891f94448e2f54e2141dc7e",
	"frontend/src/assets/llama-nightscape.jpg":                    "de7f57dc5c0cdccfc256bbd24b0b393013024420ff250037b3f4016c481c42a5",
	"frontend/src/assets/no-auth-image.jpg":                       "24e74f812485a0610f6f126b856ad0d1f98c732879c7d1c98bcbe79c97d90c48",
	"frontend/src/views/migrate/icons/vikunja-file.png":           "be0f7108451bd815fcde12bb837a89222aed8ceb196bacee3f2fa9ec9cdfdcd5",
	"frontend/public/favicon.ico":                                 "7ba8988221c6e856d137dc740a562dfc0ebf69a67b6987d221578ce429095d40",
	"frontend/public/images/icons/android-chrome-192x192.png":     "7d632fc08f4803cdbba7b656ddd36c1170a1ef0e766051478beddbd8019ecd09",
	"frontend/public/images/icons/android-chrome-512x512.png":     "f9aa60c1b2f72c32c9e3fb03e9f98967e45d0f4ffadd575453ffd12f511a52b2",
	"frontend/public/images/icons/apple-touch-icon-120x120.png":   "682ed48f31838e9f2e0827a498deb35b23cf23e54c0e3e9019f5ee50d87d7007",
	"frontend/public/images/icons/apple-touch-icon-152x152.png":   "763c6a3200efd027711bba6f0cc671061d5dd80cd68cce716f026deb6d01e94f",
	"frontend/public/images/icons/apple-touch-icon-180x180.png":   "7a27e9d75a410d8810985192292e0b72876c4c0058d1e73c4e1d914b03d8a630",
	"frontend/public/images/icons/apple-touch-icon-60x60.png":     "198cb3cb2918b01c271c2336cb82467d933b3fe70b269a8c17ae7be1649eff88",
	"frontend/public/images/icons/apple-touch-icon-76x76.png":     "b9bcaa061e32d9f9fde4c2af9c7e021f0d9c78a1f5e6006747d67b41ec0138ca",
	"frontend/public/images/icons/apple-touch-icon.png":           "7a27e9d75a410d8810985192292e0b72876c4c0058d1e73c4e1d914b03d8a630",
	"frontend/public/images/icons/badge-monochrome.png":           "0bcca2e895c5f1fbe525188769983b1ae6907d4f767e3c82f369a39c1fe0b471",
	"frontend/public/images/icons/favicon-16x16.png":              "54ea9f6499b9c70965f098fd61ca4d0f61f7a8896c483327af2562382090560c",
	"frontend/public/images/icons/favicon-32x32.png":              "d7d4938d9eb02793bb2e0b817a196f0b78ba87a70a8ad3229a87604bf16ccbef",
	"frontend/public/images/icons/favicon-tracking-32x32.png":     "77929652b0d4d66b4dfd5fb387e4cde6860a99c39d5e1e34cb612f287ed96336",
	"frontend/public/images/icons/icon-maskable.png":              "0c39823f59127c9044473288fb2655b095a447ef0ce6b24485b50fc3079ea7a9",
	"frontend/public/images/icons/msapplication-icon-144x144.png": "9b9c7b41d6c1d7f4b6b72f72976789e1554b9df5134b851cfb7f6d3ab612e6ae",
	"frontend/public/images/icons/mstile-150x150.png":             "4c29c6a99be7bf3f94fde0ec1dfe77e9a523f147a8cc53609f6cc2b291435441",
	"frontend/public/images/icons/safari-pinned-tab.svg":          "b740f3bfc387577a98adf1cd343df2a71aabbfe3651704c40e3c3bc37c4137aa",
	"pkg/notifications/logo.png":                                  "473945fe26cb82430260f2c2fdec9a3b953e963bc0e85b1355461990de296234",
	"mobile/public/apple-touch-icon.png":                          "e4ea684370a58a44e45a1d112f3ddea545e24fdbd41f8ff6e2a5085ce055186b",
	"mobile/public/icon-192.png":                                  "128b3fccf1ab7a8f99e2c1bbe65809015c5e160aa8aab7377880e3538c4ac7e7",
	"mobile/public/icon-512.png":                                  "90ff6f5e9a5d0df5f5dbcf51e5762f6407f38d7f8c744007774957459cb278bd",
	"mobile/public/icon-maskable-512.png":                         "708ec8cf76d995f32121c89984eb9645dae5d16d6cdf5159f623773e82464e7f",
}

var removedUpstreamGraphics = []string{
	"frontend/src/assets/logo-full-pride.svg",
	"frontend/originalMedia/icons",
	"frontend/originalMedia/images",
}

const generatedList = "generated.txt"

func readRepoFile(t *testing.T, path string) []byte {
	data, err := os.ReadFile(filepath.Join("..", filepath.FromSlash(path)))
	require.NoError(t, err)
	return data
}

// icoImage returns the first image embedded in an ICO file.
func icoImage(t *testing.T, data []byte) []byte {
	// 6 bytes header, then 16 bytes per entry; the offset ends the entry.
	require.Greater(t, len(data), 22)
	offset := binary.LittleEndian.Uint32(data[18:22])
	require.Less(t, int(offset), len(data))
	return data[offset:]
}

func TestBrandAssetsKeepSizes(t *testing.T) {
	for path, size := range brandRasterSizes {
		data := readRepoFile(t, path)
		if strings.HasSuffix(path, ".ico") {
			data = icoImage(t, data)
		}
		config, _, err := image.DecodeConfig(bytes.NewReader(data))
		require.NoError(t, err, path)
		actual := image.Point{X: config.Width, Y: config.Height}
		assert.Equal(t, size, actual, path)
	}
	for path, attributes := range brandSVGSizes {
		assert.Contains(t, string(readRepoFile(t, path)), attributes, path)
	}
}

func TestNoUpstreamGraphicsRemain(t *testing.T) {
	for path, upstream := range upstreamGraphics {
		sum := sha256.Sum256(readRepoFile(t, path))
		assert.NotEqual(t, upstream, hex.EncodeToString(sum[:]), "%s is still the upstream graphic", path)
	}
	for _, path := range removedUpstreamGraphics {
		assert.NoFileExists(t, filepath.Join("..", filepath.FromSlash(path)))
		assert.NoDirExists(t, filepath.Join("..", filepath.FromSlash(path)))
	}
}

func TestGeneratedListMatchesFiles(t *testing.T) {
	data, err := os.ReadFile(generatedList)
	require.NoError(t, err)

	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	require.NotEmpty(t, lines)
	assert.Equal(t, "# written by branding/build-brand-assets.py", lines[0])

	generated := lines[1:]
	assert.IsIncreasing(t, generated)
	for _, path := range generated {
		assert.FileExists(t, filepath.Join("..", filepath.FromSlash(path)))
	}
	for path := range brandRasterSizes {
		assert.Contains(t, generated, path)
	}
	for path := range brandSVGSizes {
		assert.Contains(t, generated, path)
	}
}
