# Bundled ICC print profiles

These profiles are **not** under CalenDear's MIT license, but under the zlib/libpng license
of basICColor GmbH (text in `LICENSE-basICColor.txt`; it must not be removed or changed).
The files are unmodified.

| File | Printing condition | Total ink coverage | Source |
|---|---|---|---|
| `ISOcoated_v2_300_bas.icc` | FOGRA39L, coated paper | 300 % | Scribus `resources/profiles/`, Debian `icc-profiles-free` (byte-identical, SHA-256 `b424c77f…7e886`) |
| `PSO_Uncoated_ISO12647_bas.icc` | FOGRA47L, uncoated paper | 300 % | Debian `icc-profiles-free`, `icc-profiles-basiccolor-printing2009` |

Other common profiles must not be bundled, but anyone can download them and add them in CalenDear as a
custom print profile (the licenses allow embedding them in the PDF):

- **PSO Coated v3** (FOGRA51), **PSO Uncoated v3** (FOGRA52), **ISO Coated v2 (ECI)** (FOGRA39):
  European Color Initiative, <https://eci.org/doku.php_id=en_downloads.html>
- **Coated FOGRA39** by Adobe: <https://www.adobe.com/support/downloads/iccprofiles/>

It's best to use the profile the print shop names in its print data guidelines.
