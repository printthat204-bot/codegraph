# tree-sitter-gdscript — provenance & rebuild

`src/extraction/wasm/tree-sitter-gdscript.wasm` is a vendored ABI-15 WASM
grammar for GDScript (Godot's scripting language). It is built from the
checked-in C sources of
[PrestonKnopp/tree-sitter-gdscript](https://github.com/PrestonKnopp/tree-sitter-gdscript)
(MIT), tag **v6.1.0**, commit `d2a0ee914d297b873a40dd4596bd1f7157ebc52b`.
No patch is applied and `tree-sitter generate` is not run: the build compiles
the checked-in `src/parser.c` and `src/scanner.c` as they are.

| file | sha256 |
|---|---|
| `src/parser.c` | `cc18c78720d6dfc8951e3132e1d3abeeb241b1c16c3ecdd54ff8551ad2017f04` |
| `src/scanner.c` | `175188924474f3265c49ac364695036136eb69ced21ac5e6a23e3a9d9c4a2e75` |
| `src/tree_sitter/alloc.h` | `b29c1c9fb7cc82f58c84b376df1297d6e2737a1d655fd356db0859e3c29c2fea` |
| `src/tree_sitter/array.h` | `5bdf6ed1a78e3409fd443e085ca967a64c188a5d082aaf7f819bccd53a471c94` |
| `src/tree_sitter/parser.h` | `a1f6ef161fbaf48a0e10fca90ef5290a062462b307b3898aa562993853b9f80a` |
| `LICENSE` | `d724405ce238a22c0d35769c5a36b386ad5958192efe8bbb304fb2896254575f` |
| `tree-sitter-gdscript.wasm` (built) | `42eb46aa698cb82d4bc2f0d61c8a57cdae9ec29e42c8f632430744f890879f90`, 289,796 bytes |

## Why vendored

The npm packages the project already depends on ship no GDScript grammar:
`tree-sitter-gdscript` 6.1.0 publishes no `.wasm`, and `tree-sitter-wasms`
0.1.13 has no GDScript entry. The grammar is therefore built once from source
and checked in under `src/extraction/wasm/`, which `npm run copy-assets` copies
to `dist/extraction/wasm/`.

## Rebuild

Build on Windows with a local emsdk install (no Docker, no global settings
changed) and `tree-sitter-cli` 0.25.10:

```bash
git clone --depth 1 --branch v6.1.0 https://github.com/PrestonKnopp/tree-sitter-gdscript.git ts-gdscript
git clone --depth 1 --branch 4.0.4 https://github.com/emscripten-core/emsdk.git emsdk
cd emsdk
./emsdk install 4.0.4
./emsdk activate 4.0.4
cd ../ts-gdscript
source ../emsdk/emsdk_env.sh
npx --yes tree-sitter-cli@0.25.10 build --wasm -o tree-sitter-gdscript.wasm .
cp tree-sitter-gdscript.wasm /path/to/codegraph/src/extraction/wasm/
```

`build --wasm` reads the checked-in `src/parser.c` and `src/scanner.c`; it does
not regenerate them. The checked-in file here was built with emsdk 4.0.4 and
tree-sitter-cli 0.25.10 (da6fe9beb4f7f67beb75914ca8e0d48ae48d6406). A rebuild
on another checkout can differ byte-for-byte from the checked-in file because
the compiler embeds the build path (a previous reference build was 289,723
bytes, sha256 `662ecc8f3f2a76d74ccd5fab9cec8a458377569d631006c74cdc4f00736a6cf0`,
73 bytes smaller); the grammar tables are the same and all extraction and
resolution tests pass against the checked-in build.
