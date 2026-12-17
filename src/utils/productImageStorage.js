const mongoose = require("mongoose");
const { GridFSBucket, ObjectId } = require("mongodb");

const BUCKET_NAME = "productImages";

const getBucket = () => {
  const database = mongoose.connection.db;
  if (!database) throw new Error("The image database is not connected.");
  return new GridFSBucket(database, { bucketName: BUCKET_NAME });
};

const uploadProductImage = (file) =>
  new Promise((resolve, reject) => {
    const stream = getBucket().openUploadStream(file.originalname || "product-image", {
      metadata: { contentType: file.mimetype },
    });
    stream.once("error", reject);
    stream.once("finish", () => resolve(stream.id));
    stream.end(file.buffer);
  });

const findProductImage = (fileId) =>
  getBucket().find({ _id: new ObjectId(fileId) }).next();

const openProductImage = (fileId) =>
  getBucket().openDownloadStream(new ObjectId(fileId));

const deleteProductImage = (fileId) =>
  getBucket().delete(new ObjectId(fileId));

module.exports = {
  deleteProductImage,
  findProductImage,
  openProductImage,
  uploadProductImage,
};
