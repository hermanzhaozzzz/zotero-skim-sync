# Testing Skim Sync

## Automated checks

Run `npm ci` and `npm run check` with Node.js 22.18 or later. Node's test runner uses memory-only doubles for Zotero, its filesystem APIs and Skim's subprocesses. Tests never access a Zotero profile. In particular, the integration tests execute the production `syncOne` with two simulated machines and distinct histories.

- Verify that a new document with no notes creates no attachment.
- Register the first note once, change it, and verify that subsequent saves reuse its attachment.
- Simulate a missing download, concurrent edits, a deleted copy, an interrupted write, and timestamps that Zotero can treat as unchanged.
- Reject symlinks, empty snapshots, ambiguous targets and unexpected PDF writes.
- Test setup messages in both languages and ensure an already enabled preference is silent.

## Two-Mac smoke test

Use a disposable item and a synthetic one-page PDF with no private information. Both clients should run the same Zotero version and sync the same personal library. Confirm that the PDF has arrived before testing notes.

A fixture build is scoped to the exact parent key, PDF key, parent title and filename. It uses a different plugin identifier and puts the local history under the requested temporary directory. The example keys below are placeholders. Use an empty private temporary directory on each Mac. The PDF filename must be `SkimSync-Test.pdf`.

```sh
SKIM_SYNC_TEST='{"parent":"TEST2222","pdf":"PAPER222","title":"SkimSync 测试 EXAMPLE","dir":"/tmp/SkimSync-EXAMPLE"}' npm run build
```

Check the archive's manifest for **Skim Sync (fixture)** before loading it on each machine. Do not distribute a fixture archive. A normal build omits those keys.

| Step | Pass condition |
| --- | --- |
| Start both clients | No notes attachment until the first saved note. |
| Save the first note on A | One independent attachment appears. B receives both a readable companion and native Skim attributes. |
| Save a second note on A | Same attachment key and both notes on B. |
| Edit on B | A receives the edit with the previous annotations intact. |
| Load the plugin again | No extra attachment or edit loop. |
| Keep the receiving document open | An incoming update must wait until the document is closed. |
| Compare with the original PDF | The data fork is byte-identical on both computers. |

Inspect the companion, the independent note attachment and the result of `skimnotes get -format plist FILE.pdf -`. Compare the actual annotation content, not only item counts or sync status. A WebDAV deployment can also check the note attachment's ZIP read-only. The presence of the item record alone cannot prove the bytes arrived.

After testing, unload both fixture add-ons. Move only the verified disposable parent and its test attachments to the trash. Leave unrelated data and the trash untouched. Rebuild normally before distributing the XPI.
