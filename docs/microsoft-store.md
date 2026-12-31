# Dewdrop on Microsoft Store

The Store channel uses x64 MSIX. GitHub still distributes the existing EXE and MSI installers. Store updates apply to Store installations only. Avoid running both editions against real data until migration and single-instance behavior have been tested.

Pull requests changing the packaging files run a disposable identity check. They cannot upload the test package or submit it to Microsoft.

## Package verification

Desktop 0.5.1 maps to Store 1.5.1.0. Build from a clean checkout of the reviewed commit. The packaging script uses Python 3 to verify the embedded icon and Windows SDK MakePri to index transparent taskbar variants. It unpacks the result and compares the executable and resource index to the build. Verify the resulting package in an isolated Windows session before submission.

## First publication

1. Register in [Partner Center](https://partner.microsoft.com/dashboard), reserve the app name and choose the MSIX submission path. Leave STORE_ENABLED unset.
2. In GitHub Settings → Secrets and variables → Actions → Variables, create the repository variables below. Copy the exact strings from Product identity and the reserved listing. The Tauri identifier is separate.

| Variable                     | Value                                     |
| ---------------------------- | ----------------------------------------- |
| STORE_IDENTITY_NAME          | Package/Identity/Name                     |
| STORE_PUBLISHER              | Package/Identity/Publisher, including CN= |
| STORE_PUBLISHER_DISPLAY_NAME | Package/Properties/PublisherDisplayName   |
| STORE_DISPLAY_NAME           | Reserved app name                         |
| STORE_PRODUCT_ID             | Microsoft Store product ID                |

3. After merging the workflow to main, run **Actions → Microsoft Store → Run workflow** on the intended reviewed release commit or tag containing the workflow. A manual run only builds and validates. Extract Dewdrop.msix from the Dewdrop-Store-x64 artifact. For local packaging on Windows x64 with the Windows SDK, set the four identity and display variables in the process environment, run `pnpm tauri build --no-bundle` and then `./scripts/build-store.ps1` from the root. Output goes to `src-tauri/target/store/Dewdrop.msix`.
4. Verify in a disposable Windows VM with a test-signed copy or via a private Store audience. Test clean install, WebView2 availability, launch at startup, notifications, global shortcuts, tray, custom backgrounds, backup and restore, and data retention across upgrades. Check coexistence with direct installers using synthetic data. Packaging alone does not establish compatibility.
5. Upload the package with the real identity in Partner Center. Complete the listing, screenshots, privacy URL, age ratings, markets and pricing. Explain runFullTrust for Dewdrop's Win32 desktop features. Submit for certification and wait for publication. Never upload a local placeholder-identity build.

## Automated updates

Follow [Microsoft's GitHub Actions setup](https://learn.microsoft.com/en-us/windows/apps/publish/msstore-dev-cli/github-actions). Link the Entra tenant in Partner Center and authorize a dedicated application for submissions. Create a GitHub environment named `microsoft-store` restricted to protected release tags. Limit release tag creation, updates and deletion to trusted maintainers. Configure environment secrets directly in GitHub. Never commit credentials or paste them into chat.

| Secret              | Value                    |
| ------------------- | ------------------------ |
| STORE_TENANT_ID     | Entra tenant ID          |
| STORE_CLIENT_ID     | Application client ID    |
| STORE_CLIENT_SECRET | Client secret value      |
| STORE_SELLER_ID     | Partner Center seller ID |

After first publication, set repository variable `STORE_ENABLED` to `true`. Keep a required environment reviewer for the first automated update if available. For unattended submissions, configure the environment without a manual approval gate once tested.

- Merge reviewed changes and push a new version tag from main. The existing release workflow creates a draft. It marks v0.x drafts as prereleases by default.
- Review the draft, clear the prerelease checkbox for a stable version and publish it via the GitHub UI. This publication triggers the Store workflow. Publishing via the default Actions GITHUB_TOKEN does not trigger downstream release workflows.
- The workflow checks main ancestry, runs tests, builds and validates a production package, and submits it from a separate job. Check certification and rollout in Partner Center. Delivery depends on Microsoft approval, rollout settings and device update policies.
- MSIX uses (major + 1).minor.patch.0, so v0.5.0 maps to 1.5.0.0 and v1.0.0 maps to 2.0.0.0. Keep this mapping and increase versions for every submission. See [Store numbering rules](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering).
- To pause future submissions, set STORE_ENABLED to false. If submission fails, inspect pending submissions before rerunning the failed job. Avoid overlapping releases. Publish a higher version for a corrective update.
