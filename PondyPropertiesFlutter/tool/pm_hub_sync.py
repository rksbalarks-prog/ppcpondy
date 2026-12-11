"""Copy the Pondicherry Matrimony app INTO this one as a guest app.

    python tool/pm_hub_sync.py <matrimony app's Flutter folder>

Run it from the HOST app's folder. The matrimony app itself is only READ: what
the copy needs extra (its entry, its pass login, stand-ins for packages the
Pondy apps do not carry) is in tool/pm_overlay/. It:
  1. replaces lib/hub_apps/pm/ with the matrimony app's lib/, then puts
     tool/pm_overlay/ on top;
  2. turns package:pmpondy/ imports into this app's copy;
  3. swaps SharedPreferences.getInstance() for PondyPrefs.scoped('pm');
  4. moves its asset paths to assets/hub_pm/ and copies those files;
  5. patches the few places listed in PATCHES (stops if one is not found);
  6. reports packages this app's pubspec lacks.

Re-run after a matrimony app change, then rebuild. Never edit lib/hub_apps/pm/.
Same file in every Pondy app.
"""

import os
import re
import shutil
import sys

from pondy_hub_sync import pubspec_name

PKG = 'pmpondy'
SKIP = {'main.dart', 'Alaram.dart'}

# packages replaced by tool/pm_overlay/hub_stubs/<name>.dart
STUBS = ['applovin_max', 'firebase_auth', 'firebase_messaging',
         'in_app_update', 'app_links', 'share_plus']

# imported, but needing no pubspec line of their own
OPTIONAL = {'flutter', 'flutter_test', 'pondy_host', PKG}

HOOK = "import 'package:%s/pm_hub_login.dart';\n" % PKG
PATCHES = {
    # the server refused the token: sign in again with the pass, once
    'api_http.dart': [
        (r'(\n  _signingOut = true;[^\n]*\n)', r'\1  PmHubLogin.refusedByServer();\n')],
    # Logout: the pass goes too
    'views/DashboardWidget.dart': [
        (r'(Future<void> _doLogout\(\) async \{\r?\n)',
         r'\1    await PmHubLogin.loggedOut();\n')],
    'views/SettingsWidget.dart': [
        (r'(Future<void> _doLogout\(\) async \{.*?if \(value!\) \{\r?\n)',
         r'\1          await PmHubLogin.loggedOut();\n')],
    # Register says which Pondy app it came from (admin card "Via ... App")
    'views/register/reg_api.dart': [
        (r"(\n( *)'brand': kBrandId,\r?\n)", r"\1\2'via': PmHubLogin.via,\n")],
    # always the Pondicherry brand, whatever the host was built with
    'brand.dart': [(r"const String kBrandId =\s*[^;]+;", "const String kBrandId = 'pm';")],
}


def read_assets(src):
    """The assets the matrimony pubspec lists (folders end with /)."""
    assets, inside = [], False
    with open(os.path.join(src, 'pubspec.yaml'), encoding='utf-8') as f:
        for line in f:
            if re.match(r'^  assets:\s*$', line):
                inside = True
            elif inside and re.match(r'^ {0,2}[^\s#]', line):
                inside = False
            elif inside:
                m = re.match(r'^\s+-\s+(\S+)', line)
                if m:
                    assets.append(m.group(1))
    return assets


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    src = os.path.abspath(sys.argv[1])
    host = os.getcwd()
    overlay = os.path.join(host, 'tool', 'pm_overlay')
    if pubspec_name(src) != PKG:
        raise SystemExit('%s is not the matrimony app' % src)
    if not os.path.isfile(os.path.join(host, 'lib', 'hub', 'pondy_hub.dart')):
        raise SystemExit('run this from the host app folder (lib/hub/ missing)')
    host_pkg = pubspec_name(host)
    out = os.path.join(host, 'lib', 'hub_apps', 'pm')
    asset_out = os.path.join(host, 'assets', 'hub_pm')

    shutil.rmtree(out, ignore_errors=True)
    shutil.rmtree(asset_out, ignore_errors=True)

    files = {}
    for root in (os.path.join(src, 'lib'), overlay):
        for dirpath, _, names in os.walk(root):
            for name in names:
                rel = os.path.relpath(os.path.join(dirpath, name), root).replace('\\', '/')
                if not name.endswith('.dart') or rel in SKIP:
                    continue
                with open(os.path.join(dirpath, name), encoding='utf-8', newline='') as f:
                    files[rel] = f.read()

    used, code = set(), []
    for rel, text in sorted(files.items()):
        for pat, rep in PATCHES.get(rel, []):
            text, n = re.subn(pat, rep, text, count=1, flags=re.S)
            if n != 1:
                raise SystemExit('%s: the place to patch was not found (%s) - the '
                                 'matrimony app changed; update PATCHES' % (rel, pat))
        if rel in PATCHES and 'PmHubLogin.' in text:
            m = re.search(r"^import .*?;\r?\n", text, re.M)
            text = text[:m.start()] + HOOK + text[m.start():]
        if not rel.startswith('hub_stubs/'):
            for s in STUBS:
                text = re.sub(r"""(['"])package:%s/%s\.dart\1""" % (s, s),
                              r"\1package:%s/hub_stubs/%s.dart\1" % (PKG, s), text)
        used |= set(re.findall(r"""^(?:import|export)\s+['"]package:([a-z0-9_]+)/""",
                               text, re.M))
        if 'SharedPreferences.getInstance()' in text:
            text = text.replace('SharedPreferences.getInstance()', "PondyPrefs.scoped('pm')")
            m = re.search(r"^import .*?;\r?\n", text, re.M)
            imp = "import 'package:pondy_host/hub/pondy_prefs.dart';\n"
            text = text[:m.start()] + imp + text[m.start():]
        text = text.replace('package:%s/' % PKG, 'package:%s/hub_apps/pm/' % host_pkg)
        text = text.replace('package:pondy_host/', 'package:%s/' % host_pkg)
        text = re.sub(r"""(['"])(images|language)/""", r"\1assets/hub_pm/\2/", text)
        target = os.path.join(out, *rel.split('/'))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, 'w', encoding='utf-8', newline='') as f:
            f.write('// GENERATED by tool/pm_hub_sync.py - do not edit here, '
                    're-run the sync.\n' + text)
        code.append(text)

    code = '\n'.join(code)
    copied = []
    for a in read_assets(src):
        path = os.path.join(src, *a.rstrip('/').split('/'))
        listed = ([os.path.join(path, n) for n in os.listdir(path)]
                  if a.endswith('/') else [path])
        for p in listed:
            rel = os.path.relpath(p, src).replace('\\', '/')
            if not os.path.isfile(p) or rel.startswith('images/tm/'):
                continue
            base = os.path.basename(p)
            stem = re.sub(r'\d+(\.\w+)$', '', base)  # reveal_1.jpg -> reveal_
            if base not in code and (stem == base or stem not in code):
                continue
            target = os.path.join(asset_out, *rel.split('/'))
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.copy2(p, target)
            copied.append(rel)

    with open(os.path.join(out, '_GENERATED.txt'), 'w', encoding='utf-8') as f:
        f.write('Generated by tool/pm_hub_sync.py. Do not edit.\n')
    print('pm -> lib/hub_apps/pm: %d dart files, %d assets' % (len(files), len(copied)))

    with open(os.path.join(host, 'pubspec.yaml'), encoding='utf-8') as f:
        pubspec = f.read()
    for d in sorted({'assets/hub_pm/' + os.path.dirname(c) + '/' for c in copied}):
        if '- %s\n' % d not in pubspec:
            print('  ADD to pubspec flutter/assets:  - %s' % d)
    missing = sorted(p for p in used - OPTIONAL
                     if not re.search(r'^  %s:' % p, pubspec, re.M))
    if missing:
        print('  ADD to pubspec dependencies: %s' % ', '.join(missing))


if __name__ == '__main__':
    main()
