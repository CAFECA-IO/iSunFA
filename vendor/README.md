# SheetJS CE

使用 [SheetJS 官方安裝指南](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) 建議的本地安裝方式。此處保存[官方發布的原始套件](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz)，Apache 2.0 授權全文位於壓縮檔內的 `package/LICENSE`。

在專案根目錄執行以下指令可驗證檔案完整性。

```sh
echo '8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8  vendor/xlsx-0.20.3.tgz' | shasum -a 256 -c -
```

更新時請核對官方公告與版本，並同步更新套件、校驗值、`package.json` 及 `Dockerfile`。
