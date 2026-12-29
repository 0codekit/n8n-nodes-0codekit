# Changelog

## 1.0.2

Release candidates (`1.0.2-rc.1` and later) are published to the npm channel `next` first.

Many operations that failed in 1.0.1 now work. No stored name, option value or default was removed or changed.

### Check before you update

- **Calls that failed for free can now succeed and are charged, per input item.** Check scheduled workflows, and workflows that use "Continue On Fail".
- **Files are now returned as binary data** in the property `data`, no longer as text in the JSON output. This affects 18 image and PDF operations when no URL is asked for. A step that read the file from the JSON output has to read `data`. Permanent Storage: Get File returns `data` as well and keeps readable content in the JSON output.
- **Transcribe** sends the chosen result language. It can fail if the transcription model does not support that language.
- **Text Extractor** respects "Case Sensitive". It can fail if a keyword is only there in another case.
- **Generate String** respects the Include switches. With fewer character groups, use a greater length for passwords and tokens.
- **Expressions inside grouped fields** of Split PDF, Merge PDF, QR Code and PDF keywords now send their result instead of their text. A page template whose values are missing can mean all pages.
- **Switch Time Zone** refuses a time that carries a zone offset. Give the time without an offset and set "From Time Zone".
- **Convert Currency** refuses a filled date: only the current rate is available.

### Fixed

- Wrong API paths: Validate BIC, Email, Geolocation, IBAN, Phone Number and VAT ID, Verify Domain, Convert CSV to Array, Convert CSV to JSON, Mock Data User, UTM Build, UTM Parse, HTML Parser Get.
- Wrong request fields: Get Holidays, Switch Time Zone, Detect Gender From Name, Split Full Name, Number, Convert Country Name/ISO, Convert Currency.
- JSON fields and lists: Remove Duplicates, Extract JSON Values, Contains Check.
- Empty optional fields: Get Calendar Week, Generate a random Name, Hash Text, Create Shortened URL, Generate QR Code, Markdown to PDF, Encrypt PDF, and "Pages" in Draw Text, Draw Image and both watermarks.
- Font colours with a leading `#` in Draw Text on PDF and Text Watermark on PDF.
- Convert IP to Geolocation accepts IPv6 addresses and host names.

### Added

- Edit PDF Metadata: the switch "Keep Existing Values", off by default. Turn it on to keep the title, author or subject when its field is empty.

### Known limits

- Merge PDF: the file list filled in through the form does not work yet. Use the hand-written list.
- Blur Image: "Use Image Buffer" does not work yet. Use an image URL.
- The other operations that answer with a file still return it as before.
