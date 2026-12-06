# Roster Draft

A local two-team draft using the C++ SDK's default character policy and embedded text filter. Four players take turns choosing names on one keyboard. No account, network, or API key is needed.

From this folder, use CMake 3.20+ and a C++17 compiler.

    cmake -S . -B build
    cmake --build build --config Release
    ctest --test-dir build -C Release --output-on-failure

Run build/roster on Linux or macOS, build/roster.exe with Ninja on Windows, or build/Release/roster.exe with Visual Studio. For another SDK location, add -DSDK_INCLUDE=/path/to/cpp/include to the configure command.

Try Maple, Maple again, Cedar, Oak and Elm. The duplicate should be rejected without losing the turn. Blue finishes with Maple and Oak. Amber gets Cedar and Elm.

The 32-byte limit and case-sensitive duplicate check belong to this example. Online games should load their own name rules and let the server make the final registration decision.
