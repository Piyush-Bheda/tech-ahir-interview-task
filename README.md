const EVENT = {
  name: "ONE STEP FOR NATION MARATHON",
  date: "December 8th, 2026",
  venue: "Dandi Kutir, Mahatma Mandir, Secter 13, Gandhinagar",
  reportingTime: "5:30AM",
  contact: "9106609191"
};

function onFormSubmit(e) {
  const sheet = e.range.getSheet();
  const row = e.range.getRow();

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .getValues()[0]
    .map(h => String(h).trim());

  const col = name => {
    const index = headers.indexOf(name);
    if (index === -1) throw new Error("Missing column header: " + name);
    return index + 1;
  };

  const name = sheet.getRange(row, col("Name")).getValue();
  const email = sheet.getRange(row, col("Email")).getValue();

  const idCol = col("Whatsapp Number");
  const statusCol = col("Check-in Status");
  const timeCol = col("Check-in Time");
  const emailStatusCol = col("Email Status");

  // Generate a unique sequential participant number.
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  let participantNumber;

  try {
    const props = PropertiesService.getScriptProperties();
    let counter = Number(props.getProperty("MRN_COUNTER") || 0);

    // On first run, initialize from existing participant numbers.
    if (!props.getProperty("MRN_COUNTER")) {
      const existing = sheet.getRange(2, idCol, Math.max(sheet.getLastRow() - 1, 1))
        .getValues()
        .flat();

      existing.forEach(value => {
        const match = String(value).match(/^MRN-(\d+)$/);
        if (match) counter = Math.max(counter, Number(match[1]));
      });
    }

    counter++;
    props.setProperty("MRN_COUNTER", String(counter));

    participantNumber = "MRN-" + String(counter).padStart(5, "0");

    sheet.getRange(row, idCol).setValue(participantNumber);
    sheet.getRange(row, statusCol).setValue("Not Checked In");
    sheet.getRange(row, timeCol).clearContent();
    sheet.getRange(row, emailStatusCol).setValue("Pending");

  } finally {
    lock.releaseLock();
  }

  // Send confirmation email.
  const subject = "Marathon Registration Confirmed – " + participantNumber;

  const body = `
Dear ${name},

Your registration for ${EVENT.name} has been successfully confirmed.

YOUR PARTICIPANT NUMBER: ${participantNumber}

IMPORTANT: Please save this email and show your participant number
at the registration desk on event day for verification.

Event Details:
Event: ${EVENT.name}
Date: ${EVENT.date}
Venue: ${EVENT.venue}
Reporting Time: ${EVENT.reportingTime}

Please arrive on time and follow the instructions of the event volunteers.

Regards,
${EVENT.organiser}
${EVENT.contact}
`;

  try {
    MailApp.sendEmail(email, subject, body);
    sheet.getRange(row, emailStatusCol).setValue("Sent");
  } catch (error) {
    sheet.getRange(row, emailStatusCol).setValue("Failed: " + error.message);
  }
}