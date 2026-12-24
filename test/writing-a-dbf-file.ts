import {expect} from 'chai';
import {CreateOptions, DBFFile, FieldDescriptor, OpenOptions} from 'dbffile';
import {promises as fs, readdirSync, unlinkSync} from 'fs';
import * as path from 'path';




describe('Writing a DBF file', () => {

    interface Test {

        /** Test description. */
        description: string;

        /** The name of the DBF file fixture to copy from (not the full path). */
        filename: string;

        /** The options to use when opening/creating the source/target DBF files. */
        options?: OpenOptions & CreateOptions;

        /** The expected number of records in the source file. */
        recordCount: number;

        /** Field descriptors for fields added while copying from source to target file. */
        newFields: FieldDescriptor[];

        /** Function to map from a source record to a target record while copying. */
        newRecord: (record: Record<string, unknown>, i: number) => object;

        /** Expected field values in the first record of the target file. */
        firstRecord: Record<string, unknown>;

        /** Expected error message, if any, when attempting to create/write the file. */
        error?: string;
    }

    let tests: Test[] = [
        {
            description: 'DBF with default encoding',
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'NO', type: 'I', size: 4}],
            newRecord: (record, i) => ({ ...record, NO: i }),
            firstRecord: { AFCLPD: 'W', AFHRPW: 2.92308, AFLVCL: 0.00, AFCRDA: new Date('1999-03-25'), AFPSDS: '', NO: 0 },
        },
        {
            description: 'DBF with non-default encoding',
            filename: 'WSPMST.DBF',
            options: {encoding: 'tis620'},
            recordCount: 100,
            newFields: [{name: 'FIELD1', type: 'C', size: 20}],
            newRecord: record => ({...record, FIELD1: 'ทดสอบ'}),
            firstRecord: {DISPNAME: 'รองเท้าบุรุษADDA 61S02-M1', GROUP: '5', LEVEL: 'N', FIELD1: 'ทดสอบ'},
        },
        {
            description: `DBF with an 'F' (float) field`,
            filename: 'dbase_03_fixed.dbf',
            recordCount: 14,
            newFields: [{ name: 'FLOAT1', type: 'F', size: 20, decimalPlaces: 3}],
            newRecord: record => ({ ...record, FLOAT1: Math.ceil(record.Northing as number) / 1000}),
            firstRecord: {Circular_D: '12', Condition: 'Good', Northing: 557904.898, FLOAT1: 5.57905e2},
        },
        {
            description: `DBF with an 'Y' (currency) field`,
            filename: 'dbase_currency.dbf',
            recordCount: 2,
            newFields: [{ name: 'TEST1', type: 'Y', size: 8}, { name: 'TEST2', type: 'Y', size: 8}],
            newRecord: record => ({ ...record, TEST1: -1234.56789, TEST2: 5000005.7}),
            firstRecord: { UP: 350.0000, TEST1: -1234.5679, TEST2: 5000005.7000 },
        },
        {
            description: `DBF with memo file (version 0x83)`,
            filename: 'dbase_83.dbf',
            recordCount: 0,
            newFields: [],
            newRecord: record => record,
            firstRecord: {},
            error: 'Writing to files with memo fields is not supported.',
        },
        {
            description: `DBF with memo file (version 0x8b)`,
            filename: 'dbase_8b.dbf',
            options: {fileVersion: 0x8b},
            recordCount: 0,
            newFields: [],
            newRecord: record => record,
            firstRecord: {},
            error: 'Writing to files with memo fields is not supported.',
        },
        {
            description: `VFP DBF with an 'T' (DateTime) field`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => record,
            firstRecord: {
                FIELD1: 'carlos manuel',
                FIELD2: new Date('2013-12-12'),
                FIELD3: new Date('2013-12-12 08:30:00 GMT'),
                FIELD4: 17000000000,
                FIELD5: 2500.55,
                FIELD6: true,
            },
        },
        {
            // This date is stored as Julian day 0x258C20, so the first byte of the field is the same as a space.
            description: `VFP DBF with a DateTime value that starts with byte 0x20`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2025-01-28 10:00:00 GMT')}),
            firstRecord: {FIELD3: new Date('2025-01-28 10:00:00 GMT')},
        },
        {
            description: `VFP DBF with a DateTime value with milliseconds`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2028-02-29T12:34:56.789Z')}),
            firstRecord: {FIELD3: new Date('2028-02-29T12:34:56.789Z')},
        },
        {
            description: `VFP DBF with a DateTime value before 1970 with milliseconds`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('1960-05-05T06:07:08.500Z')}),
            firstRecord: {FIELD3: new Date('1960-05-05T06:07:08.500Z')},
        },
        {
            description: `VFP DBF with a DateTime value in the last millisecond of the year`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2027-12-31T23:59:59.999Z')}),
            firstRecord: {FIELD3: new Date('2027-12-31T23:59:59.999Z')},
        },
        {
            // VFP stores some whole-second times like this, so they are rounded up when read.
            description: `VFP DBF with a DateTime value one millisecond short of a whole second`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2028-02-29T12:34:56.999Z')}),
            firstRecord: {FIELD3: new Date('2028-02-29T12:34:57.000Z')},
        },
        {
            description: `VFP DBF with a DateTime value four milliseconds short of a whole second`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2028-02-29T12:34:56.996Z')}),
            firstRecord: {FIELD3: new Date('2028-02-29T12:34:57.000Z')},
        },
        {
            description: `VFP DBF with a DateTime value five milliseconds short of a whole second`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2028-02-29T12:34:56.995Z')}),
            firstRecord: {FIELD3: new Date('2028-02-29T12:34:56.995Z')},
        },
        {
            description: `VFP DBF with a DateTime value four milliseconds before midnight`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('2027-12-31T23:59:59.996Z')}),
            firstRecord: {FIELD3: new Date('2027-12-31T23:59:59.996Z')},
        },
        {
            description: `VFP DBF with memo file (version 0x30)`,
            filename: 'vfp9_30_memo.dbf',
            options: {fileVersion: 0x30},
            recordCount: 0,
            newFields: [],
            newRecord: record => record,
            firstRecord: {},
            error: 'Writing to files with memo fields is not supported.',
        },
        {
            description: `DBF with unsupported version`,
            filename: 'dbase_83.dbf',
            options: {fileVersion: 0x31 as any},
            recordCount: 0,
            newFields: [],
            newRecord: record => record,
            firstRecord: {},
            error: 'Invalid file version 49',
        },
        {
            description: `DBF with unsupported field type`,
            filename: 'dbase_31.dbf',
            options: {readMode: 'loose'},
            recordCount: 0,
            newFields: [],
            newRecord: record => record,
            firstRecord: {},
            error: `Type '0' is not supported`,
        },
        {
            description: `DBF with invalid field value (string type mismatch)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFCLPD: 1234}),
            firstRecord: {},
            error: `AFCLPD: expected a string`,
        },
        {
            description: `DBF with invalid field value (string too long)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFCLPD: 'blah '.repeat(60)}),
            firstRecord: {},
            error: `AFCLPD: text is too long (maximum length is 255 chars)`,
        },
        {
            description: `DBF with invalid field value (number type mismatch)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFHRPW: 'not a number'}),
            firstRecord: {},
            error: `AFHRPW: expected a number`,
        },
        {
            description: `DBF with invalid field value (number too large)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFWKEN: 1234}),
            firstRecord: {},
            error: `AFWKEN: number is too large for the field (maximum length is 3 chars)`,
        },
        {
            description: `DBF with invalid field value (negative number too large)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFWKEN: -100}),
            firstRecord: {},
            error: `AFWKEN: number is too large for the field (maximum length is 3 chars)`,
        },
        {
            description: `DBF with number values that fill the field or only lose fraction digits`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFWKEN: -99, AFACGR: 12.75, AFHRPW: 123456789}),
            firstRecord: {AFWKEN: -99, AFACGR: 12, AFHRPW: 123456789},
        },
        {
            description: `DBF with tiny number values that only lose fraction digits`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFHRPW: 0.1 + 0.2 - 0.3}),
            firstRecord: {AFHRPW: 0},
        },
        {
            description: `DBF with invalid field value (integer too large)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'NO', type: 'I', size: 4}],
            newRecord: (record, i) => ({...record, NO: i === 1 ? 2 ** 31 : i}),
            firstRecord: {},
            error: `NO: number is out of range for an integer field (-2147483648 to 2147483647)`,
        },
        {
            description: `DBF with integer values at the limits of the field`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'NO', type: 'I', size: 4}, {name: 'NO2', type: 'I', size: 4}],
            newRecord: record => ({...record, NO: 2147483647, NO2: -2147483648}),
            firstRecord: {NO: 2147483647, NO2: -2147483648},
        },
        {
            description: `DBF with invalid field value (NaN in a number field)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFHRPW: NaN}),
            firstRecord: {},
            error: `AFHRPW: expected a finite number`,
        },
        {
            description: `DBF with invalid field value (infinity in a number field)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'NUM', type: 'N', size: 10}],
            newRecord: record => ({...record, NUM: -Infinity}),
            firstRecord: {},
            error: `NUM: expected a finite number`,
        },
        {
            description: `DBF with invalid field value (NaN in an integer field)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'NO', type: 'I', size: 4}],
            newRecord: record => ({...record, NO: NaN}),
            firstRecord: {},
            error: `NO: expected a finite number`,
        },
        {
            description: `DBF with invalid field value (invalid date in a DateTime field)`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: new Date('invalid')}),
            firstRecord: {},
            error: `FIELD3: expected a valid date`,
        },
        {
            description: `DBF with currency values near the limits of the field`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'MAX', type: 'Y', size: 8}, {name: 'MIN', type: 'Y', size: 8}],
            newRecord: record => ({...record, MAX: 922337203685477, MIN: -922337203685477}),
            firstRecord: {MAX: 922337203685477, MIN: -922337203685477},
        },
        {
            description: `DBF with date values at the limits of the field`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [{name: 'MIN', type: 'D', size: 8}, {name: 'MAX', type: 'D', size: 8}],
            newRecord: record => ({...record, MIN: new Date('0000-01-01'), MAX: new Date('9999-12-31')}),
            firstRecord: {MIN: new Date('0000-01-01'), MAX: new Date('9999-12-31')},
        },
        {
            description: `VFP DBF with an empty string in a DateTime field`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD3: ''}),
            firstRecord: {FIELD3: null},
        },
        {
            description: `DBF with invalid field value (date type mismatch)`,
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFCRDA: '1999-03-25'}),
            firstRecord: {},
            error: `AFCRDA: expected a date`,
        },
        {
            description: `DBF with invalid field value (boolean type mismatch)`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD6: 0}),
            firstRecord: {},
            error: `FIELD6: expected a boolean`,
        },
        {
            description: 'DBF with field values set to null',
            filename: 'PYACFL.DBF',
            recordCount: 15,
            newFields: [],
            newRecord: record => ({...record, AFCLPD: null, AFHRPW: null, AFCRDA: null}),
            firstRecord: {AFCLPD: '', AFHRPW: null, AFCRDA: null},
        },
        {
            description: `VPF DBF with field values set to null`,
            filename: 'vfp9_30.dbf',
            recordCount: 2,
            newFields: [],
            newRecord: record => ({...record, FIELD1: null, FIELD3: null, FIELD4: null, FIELD6: null}),
            firstRecord: {FIELD1: '', FIELD3: null, FIELD4: null, FIELD6: null},
        },
        {
            description: `DBF with non latin-1 headersl`,
            filename: 'dbase_not_latin1.dbf',
            options: {encoding: 'big5'},
            recordCount: 1,
            newFields: [],
            newRecord: record => record,
            firstRecord: {畜主姓名: '徐', 電話: '292', 地址: '台北縣永和', 微晶片號碼: '00013', 狂犬病牌號: '87A', 犬名: '小小', 品種: '約克夏', 性別: '公', 出生日期: new Date('1991-04-16'), 登入日期: new Date('1998-04-28')},
        },
    ];

    for (let filename of readdirSync(path.join(__dirname, './fixtures'))) {
        if (filename.endsWith('.out')) unlinkSync(path.join(__dirname, './fixtures', filename));
    }

    tests.forEach(test => {
        it(test.description, async () => {
            let expectedRecordCount = test.recordCount;
            let expectedFirstRecord: Record<string, unknown> | undefined = test.firstRecord;
            let expectedError = test.error;

            let dstDbf: DBFFile;
            let records: Record<string, unknown>[];
            let srcPath = path.join(__dirname, `./fixtures/${test.filename}`);
            let dstPath = path.join(__dirname, `./fixtures/${test.filename}.out`);
            try {
                let srcDbf = await DBFFile.open(srcPath, test.options);
                dstDbf = await DBFFile.create(dstPath, srcDbf.fields.concat(test.newFields), test.options as any);
                records = await srcDbf.readRecords(100);
                await dstDbf.appendRecords(records.map(test.newRecord));
                dstDbf = await DBFFile.open(dstPath, test.options);
                records = await dstDbf.readRecords(500);
            }
            catch (err: any) {
                expect(err.message).equals(expectedError ?? '??????');
                return;
            }
            finally {
                await fs.unlink(dstPath).catch(() => {});
            }
            expect(dstDbf.recordCount, 'the record count should match').equals(expectedRecordCount);
            expect(records[0], 'first record should match').to.deep.include(expectedFirstRecord!);
            expect(undefined).equals(expectedError);
        });
    });

    it('DBF is left unchanged when any record in a batch is invalid', async () => {
        let dstPath = path.join(__dirname, './fixtures/invalid-batch.dbf.out');
        try {
            let dbf = await DBFFile.create(dstPath, [{name: 'QTY', type: 'N', size: 3}]);
            await dbf.appendRecords([{QTY: 1}]);
            let bytesBefore = await fs.readFile(dstPath);

            let error = await dbf.appendRecords([{QTY: 2}, {QTY: 1234}, {QTY: 3}]).catch(err => err);
            expect(error).to.be.an('error');
            expect(error.message).equals('QTY: number is too large for the field (maximum length is 3 chars)');
            expect(dbf.recordCount, 'the record count should be unchanged').equals(1);
            expect((await fs.readFile(dstPath)).equals(bytesBefore), 'the file should be unchanged').equals(true);
        }
        finally {
            await fs.unlink(dstPath).catch(() => {});
        }
    });

    it('DBF is left unchanged when an integer value in a batch is out of range', async () => {
        let dstPath = path.join(__dirname, './fixtures/invalid-integer-batch.dbf.out');
        try {
            let dbf = await DBFFile.create(dstPath, [{name: 'NO', type: 'I', size: 4}], {fileVersion: 0x30});
            await dbf.appendRecords([{NO: 1}]);
            let bytesBefore = await fs.readFile(dstPath);

            let error = await dbf.appendRecords([{NO: 2}, {NO: -(2 ** 31) - 1}, {NO: 3}]).catch(err => err);
            expect(error).to.be.an('error');
            expect(error.message).equals('NO: number is out of range for an integer field (-2147483648 to 2147483647)');
            expect(dbf.recordCount, 'the record count should be unchanged').equals(1);
            expect((await fs.readFile(dstPath)).equals(bytesBefore), 'the file should be unchanged').equals(true);
        }
        finally {
            await fs.unlink(dstPath).catch(() => {});
        }
    });

    const invalidValueTests: Array<{description: string, field: FieldDescriptor, valid: unknown, invalid: unknown, error: string}> = [
        {
            description: 'NaN currency value',
            field: {name: 'PRICE', type: 'Y', size: 8},
            valid: 1.5,
            invalid: NaN,
            error: 'PRICE: expected a finite number',
        },
        {
            description: 'currency value too large',
            field: {name: 'PRICE', type: 'Y', size: 8},
            valid: 1.5,
            invalid: 922337203685478,
            error: 'PRICE: number is out of range for a currency field (-922337203685477.5808 to 922337203685477.5807)',
        },
        {
            description: 'currency value too small',
            field: {name: 'PRICE', type: 'Y', size: 8},
            valid: 1.5,
            invalid: -922337203685478,
            error: 'PRICE: number is out of range for a currency field (-922337203685477.5808 to 922337203685477.5807)',
        },
        {
            description: 'date with a year above 9999',
            field: {name: 'SOLD', type: 'D', size: 8},
            valid: new Date('2024-01-03'),
            invalid: new Date('+020223-01-15'),
            error: 'SOLD: date is out of range for a date field (year must be 0 to 9999)',
        },
        {
            description: 'date with a year below 0',
            field: {name: 'SOLD', type: 'D', size: 8},
            valid: new Date('2024-01-03'),
            invalid: new Date('-000001-12-31'),
            error: 'SOLD: date is out of range for a date field (year must be 0 to 9999)',
        },
        {
            description: 'string in a double field',
            field: {name: 'RATIO', type: 'B', size: 8, decimalPlaces: 2},
            valid: 1.5,
            invalid: 'abc',
            error: 'RATIO: expected a number',
        },
        {
            description: 'bigint in a double field',
            field: {name: 'RATIO', type: 'B', size: 8, decimalPlaces: 2},
            valid: 1.5,
            invalid: BigInt(10),
            error: 'RATIO: expected a number',
        },
        {
            description: 'string in a DateTime field',
            field: {name: 'SOLDAT', type: 'T', size: 8},
            valid: new Date('2024-01-03T10:00:00Z'),
            invalid: '2024-01-03',
            error: 'SOLDAT: expected a date',
        },
        {
            description: 'invalid date',
            field: {name: 'SOLD', type: 'D', size: 8},
            valid: new Date('2024-01-03'),
            invalid: new Date('invalid'),
            error: 'SOLD: expected a valid date',
        },
    ];
    invalidValueTests.forEach(({description, field, valid, invalid, error: expectedError}) => {
        it(`DBF is left unchanged when a batch contains an invalid value (${description})`, async () => {
            let dstPath = path.join(__dirname, `./fixtures/invalid-${field.name}-batch.dbf.out`);
            try {
                let dbf = await DBFFile.create(dstPath, [field], {fileVersion: 0x30});
                await dbf.appendRecords([{[field.name]: valid}]);
                let bytesBefore = await fs.readFile(dstPath);

                let batch = [valid, invalid, valid].map(value => ({[field.name]: value}));
                let error = await dbf.appendRecords(batch).catch(err => err);
                expect(error).to.be.an('error');
                expect(error.message).equals(expectedError);
                expect(dbf.recordCount, 'the record count should be unchanged').equals(1);
                expect((await fs.readFile(dstPath)).equals(bytesBefore), 'the file should be unchanged').equals(true);
            }
            finally {
                await fs.unlink(dstPath).catch(() => {});
            }
        });
    });

    describe('Appending to files that end early', () => {
        let dstPath = path.join(__dirname, './fixtures/ends-early.dbf.out');
        let removeFile = () => fs.unlink(dstPath).catch(() => {});
        beforeEach(removeFile);
        afterEach(removeFile);

        // Make a file whose header says 5 records, then cut it to the given number of bytes after the header.
        // Each record is 10 bytes.
        async function createFile(bytesAfterHeader: number) {
            let dbf = await DBFFile.create(dstPath, [{name: 'ID', type: 'N', size: 9}]);
            await dbf.appendRecords([1, 2, 3, 4, 5].map(ID => ({ID})));
            await fs.truncate(dstPath, dbf._headerLength + bytesAfterHeader);
        }

        const truncatedTests = [
            {description: 'whole records missing', bytesAfterHeader: 30, foundCount: 3},
            {description: 'last byte missing', bytesAfterHeader: 49, foundCount: 4},
            {description: 'all records missing', bytesAfterHeader: 0, foundCount: 0},
        ];
        for (let readMode of ['strict', 'loose'] as const) {
            truncatedTests.forEach(({description, bytesAfterHeader, foundCount}) => {
                it(`truncated DBF is left unchanged in '${readMode}' mode (${description})`, async () => {
                    await createFile(bytesAfterHeader);
                    let bytesBefore = await fs.readFile(dstPath);

                    let dbf = await DBFFile.open(dstPath, {readMode});
                    let error = await dbf.appendRecords([{ID: 6}]).catch(err => err);
                    expect(error).to.be.an('error');
                    expect(error.message).equals(
                        `Cannot append to truncated file '${dstPath}': expected 5 records but found ${foundCount}.`
                    );
                    expect(dbf.recordCount, 'the record count should be unchanged').equals(5);
                    expect((await fs.readFile(dstPath)).equals(bytesBefore), 'the file should be unchanged').equals(true);
                });
            });
        }

        it('can append to a complete DBF that has no EOF marker', async () => {
            await createFile(50);
            await (await DBFFile.open(dstPath)).appendRecords([{ID: 6}]);
            let records = await (await DBFFile.open(dstPath)).readRecords();
            expect(records.map(r => r.ID)).deep.equals([1, 2, 3, 4, 5, 6]);
        });
    });
});
