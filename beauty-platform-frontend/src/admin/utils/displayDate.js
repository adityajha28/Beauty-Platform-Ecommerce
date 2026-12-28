const dateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true,
});

export function displayDate(value, withTime = true) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not provided';
  const day = dateFormat.format(date);
  if (!withTime || /^\d{4}-\d{2}-\d{2}$/.test(value)) return day;
  return day + ' · ' + timeFormat.format(date).toUpperCase() + ' IST';
}

export function appointmentTime(booking) {
  const date = booking.bookingDate || booking.date;
  const slot = booking.slot?.trim();
  if (!date && !slot) return 'Not scheduled';
  return [date && displayDate(date, false), slot && slot + ' IST'].filter(Boolean).join(' · ');
}
