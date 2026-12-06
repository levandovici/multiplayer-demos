#include <cstdint>
#include <iostream>
#include <string>
#include <vector>
#include <michitai/multiplayer/Moderation/NameRules.h>
#include <michitai/multiplayer/Moderation/TextFilter.h>

using namespace michitai::multiplayer::moderation;

struct Draft {
    std::vector<std::string> names;

    std::string add(const std::string& name) {
        if (names.size() >= 4) return "Roster full";
        if (name.size() > 32) return "Use at most 32 UTF-8 bytes";
        auto reason = NameRules::defaultRules().validate(name);
        if (!reason.empty()) return reason;
        if (!TextFilter::isClean(name)) return "Choose a different name";
        for (const auto& existing : names)
            if (existing == name) return "Already drafted";
        names.push_back(name);
        return {};
    }
};

int main(int argc, char** argv) {
    Draft draft;
    if (argc == 2 && std::string(argv[1]) == "--test") {
        if (draft.add("").empty() || draft.add("Maple7").empty()) return 1;
        for (auto name : {"Maple", "Cedar", "Oak", "Elm"})
            if (!draft.add(name).empty() || draft.add(name).empty()) return 1;
        return draft.names.size() == 4 && !draft.add("Ash").empty() ? 0 : 1;
    }
    std::cout << "Roster Draft | Pick four distinct names. Latin letters only.\n";
    while (draft.names.size() < 4) {
        std::cout << (draft.names.size() % 2 ? "Amber" : "Blue") << " pick > ";
        std::string name;
        if (!std::getline(std::cin, name)) return 0;
        auto error = draft.add(name);
        if (!error.empty()) std::cout << error << '\n';
    }
    for (int i = 0; i < 2; ++i)
        std::cout << (i ? "Amber: " : "Blue: ") << draft.names[i] << " + " << draft.names[i+2] << '\n';
}
