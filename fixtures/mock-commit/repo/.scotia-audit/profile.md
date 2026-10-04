# Scotia audit profile — shared by the architecture and code-quality skills.
project_type: feature-library
react_native: 0.76.5
rn_architecture: new (RN default)
package_manager: pnpm
expo: no
src_root: src
layers_root: src/private
values_root: src/private/values
naming_variant: feature-library
base_branch: origin/develop
typecheck_cmd: pnpm typecheck
lint_cmd: pnpm lint
eslint: none
design_system: none
theme_hook: useCanvasCoreTheme
max_component_lines: 200
max_jsx_elements: 40
max_state_hooks: 4
max_handlers: 6
uses: @react-navigation/native-stack
exclude:
disabled_rules:
