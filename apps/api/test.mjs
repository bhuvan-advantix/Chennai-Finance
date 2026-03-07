import bcrypt from 'bcrypt';
const hash = '$2b$10$8K1p/a0dL1LXMIgoEDFrwOehBXHKwaKOr5RDqBxeEu8wSYiXEyAXy';

async function test() {
    console.log('admin123:', await bcrypt.compare('admin123', hash));
    console.log('password123:', await bcrypt.compare('password123', hash));
    console.log('admin:', await bcrypt.compare('admin', hash));
}
test();
